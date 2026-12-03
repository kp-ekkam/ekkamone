const pool   = require('../db/pool');
const multer = require('multer');
const path   = require('path');
const fs     = require('fs');

// ── storage helpers ──────────────────────────────────────────────────────────

const { getActiveAccount } = require('./cloud-accounts.controller');

// Local disk storage as default / fallback
const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const diskStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename:    (_req, file, cb) => {
    const unique = Date.now() + '-' + Math.round(Math.random() * 1e6);
    cb(null, unique + path.extname(file.originalname));
  },
});

const upload = multer({
  storage: diskStorage,
  limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB
}).single('file');

// ── S3 upload (lazy-loaded) ──────────────────────────────────────────────────

async function uploadToS3(filePath, key, account) {
  const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
  const client = new S3Client({
    region: account.s3_region || 'ap-south-1',
    credentials: account.s3_access_key_id ? {
      accessKeyId:     account.s3_access_key_id,
      secretAccessKey: account.s3_secret_key,
    } : undefined, // falls back to IAM role / env creds if not set
  });
  const fileBuffer = fs.readFileSync(filePath);
  const stat = fs.statSync(filePath);
  await client.send(new PutObjectCommand({
    Bucket:        account.s3_bucket,
    Key:           key,
    Body:          fileBuffer,
    ContentLength: stat.size,
  }));
  fs.unlinkSync(filePath);
}

async function uploadToAzure(filePath, blobName, account) {
  const { BlobServiceClient } = require('@azure/storage-blob');
  const client = BlobServiceClient.fromConnectionString(account.az_connection_string || '');
  const container = client.getContainerClient(account.az_container || '');
  await container.uploadFile(filePath, blobName);
  fs.unlinkSync(filePath);
}

// ── controller actions ───────────────────────────────────────────────────────

const PDF_ONLY = ['po', 'invoice'];
function isPdf(file) {
  if (file.mimetype !== 'application/pdf' && path.extname(file.originalname).toLowerCase() !== '.pdf') return false;
  // Check the file really is a PDF (starts with %PDF-), not just named like one
  try {
    const fd = fs.openSync(file.path, 'r');
    const buf = Buffer.alloc(5);
    fs.readSync(fd, buf, 0, 5, 0);
    fs.closeSync(fd);
    return buf.toString('latin1') === '%PDF-';
  } catch { return false; }
}

function uploadFile(req, res) {
  upload(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: 'No file provided' });

    const { entityType, entityId } = req.params;
    // Billing documents (PO / invoice) aren't tied to a single project
    const projectId = req.params.projectId ? parseInt(req.params.projectId) : null;
    const validTypes = ['proposal', 'sow', 'invoice', 'po'];
    const discard = () => { if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path); };
    if (!validTypes.includes(entityType)) { discard(); return res.status(400).json({ error: 'Invalid entity type' }); }
    if (PDF_ONLY.includes(entityType) && !isPdf(req.file)) {
      discard();
      return res.status(400).json({ error: 'Only PDF files can be attached to POs and invoices' });
    }

    try {
      const account = await getActiveAccount();
      const provider = account?.provider || 'local';
      let storageKey = req.file.filename;
      const folder = projectId ? `documents/${projectId}` : 'billing';

      try {
        if (provider === 's3' && account?.s3_bucket) {
          const key = `${folder}/${entityType}/${entityId}/${req.file.filename}`;
          await uploadToS3(req.file.path, key, account);
          storageKey = key;
        } else if (provider === 'azure' && account?.az_container) {
          const blobName = `${folder}/${entityType}/${entityId}/${req.file.filename}`;
          await uploadToAzure(req.file.path, blobName, account);
          storageKey = blobName;
        }
        // else: file stays on disk at req.file.path, key is filename
      } catch (uploadErr) {
        // Clean up temp file so disk doesn't accumulate orphans
        if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
        throw uploadErr;
      }

      const [r] = await pool.query(
        `INSERT INTO document_files
           (entity_type, entity_id, project_id, original_name, storage_provider, storage_key, size, mime_type, uploaded_by)
         VALUES (?,?,?,?,?,?,?,?,?)`,
        [entityType, parseInt(entityId), projectId,
         req.file.originalname, provider, storageKey,
         req.file.size, req.file.mimetype, req.user?.id || null]
      );

      const [[row]] = await pool.query('SELECT * FROM document_files WHERE id=?', [r.insertId]);
      res.status(201).json(row);
    } catch (e) {
      console.error('Upload error:', e);
      res.status(500).json({ error: 'Upload failed: ' + e.message });
    }
  });
}

async function listFiles(req, res) {
  const { entityType, entityId } = req.params;
  try {
    const [rows] = await pool.query(
      `SELECT df.*, u.name AS uploaded_by_name
       FROM document_files df
       LEFT JOIN users u ON u.id = df.uploaded_by
       WHERE df.entity_type=? AND df.entity_id=?
       ORDER BY df.created_at DESC`,
      [entityType, parseInt(entityId)]
    );
    res.json(rows);
  } catch { res.status(500).json({ error: 'Server error' }); }
}

async function downloadFile(req, res) {
  const { id } = req.params;
  try {
    const [[file]] = await pool.query('SELECT * FROM document_files WHERE id=?', [id]);
    if (!file) return res.status(404).json({ error: 'Not found' });

    if (file.storage_provider === 'local') {
      const filePath = path.join(UPLOAD_DIR, file.storage_key);
      if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'File not found on disk' });
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(file.original_name)}"`);
      res.sendFile(filePath);
    } else if (file.storage_provider === 's3') {
      const account = await getActiveAccount();
      const { S3Client, GetObjectCommand } = require('@aws-sdk/client-s3');
      const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
      const client = new S3Client({
        region: account?.s3_region || 'ap-south-1',
        credentials: account?.s3_access_key_id ? {
          accessKeyId:     account.s3_access_key_id,
          secretAccessKey: account.s3_secret_key,
        } : undefined,
      });
      const url = await getSignedUrl(client, new GetObjectCommand({ Bucket: account?.s3_bucket, Key: file.storage_key }), { expiresIn: 300 });
      res.json({ url });
    } else if (file.storage_provider === 'azure') {
      const account = await getActiveAccount();
      // Return the blob URL — direct URL (assumes container has read-level SAS or public access)
      const { BlobServiceClient } = require('@azure/storage-blob');
      const serviceClient = BlobServiceClient.fromConnectionString(account?.az_connection_string || '');
      const containerClient = serviceClient.getContainerClient(account?.az_container || '');
      const blobClient = containerClient.getBlobClient(file.storage_key);
      res.json({ url: blobClient.url });
    }
  } catch (e) {
    console.error('Download error:', e);
    res.status(500).json({ error: 'Download failed' });
  }
}

async function deleteFile(req, res) {
  const { id } = req.params;
  try {
    const [[file]] = await pool.query('SELECT * FROM document_files WHERE id=?', [id]);
    if (!file) return res.status(404).json({ error: 'Not found' });

    if (PDF_ONLY.includes(file.entity_type) && String(req.user?.role).toLowerCase() !== 'admin') {
      const [[ok]] = await pool.query('SELECT 1 FROM role_permissions WHERE role_name=? AND permission=? LIMIT 1', [req.user?.role, 'edit_billing']);
      if (!ok) return res.status(403).json({ error: 'Forbidden — requires permission: edit_billing' });
    }

    if (file.storage_provider === 'local') {
      const filePath = path.join(UPLOAD_DIR, file.storage_key);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }
    // For S3/Azure, leave blob deletion as a future enhancement (or add SDK calls here)

    await pool.query('DELETE FROM document_files WHERE id=?', [id]);
    res.json({ ok: true });
  } catch { res.status(500).json({ error: 'Server error' }); }
}

module.exports = { uploadFile, listFiles, downloadFile, deleteFile };
