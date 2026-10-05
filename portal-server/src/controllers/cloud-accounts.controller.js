const pool = require('../db/pool');

// Mask secret fields for list/get responses
function mask(row) {
  if (!row) return row;
  return {
    ...row,
    s3_secret_key:        row.s3_secret_key        ? '••••••••' : null,
    az_connection_string: row.az_connection_string  ? '••••••••' : null,
  };
}

async function list(req, res) {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM cloud_accounts ORDER BY is_active DESC, created_at DESC'
    );
    res.json(rows.map(mask));
  } catch (e) { console.error('cloud-accounts list:', e); res.status(500).json({ error: e.message }); }
}

async function create(req, res) {
  const { name, provider, s3_bucket, s3_region, s3_access_key_id, s3_secret_key,
          az_connection_string, az_container } = req.body;
  if (!name || !provider) return res.status(400).json({ error: 'name and provider are required' });

  try {
    const [r] = await pool.query(
      `INSERT INTO cloud_accounts
         (name, provider, s3_bucket, s3_region, s3_access_key_id, s3_secret_key,
          az_connection_string, az_container)
       VALUES (?,?,?,?,?,?,?,?)`,
      [name, provider,
       s3_bucket||null, s3_region||null, s3_access_key_id||null, s3_secret_key||null,
       az_connection_string||null, az_container||null]
    );
    const [[row]] = await pool.query('SELECT * FROM cloud_accounts WHERE id=?', [r.insertId]);
    res.status(201).json(mask(row));
  } catch (e) { console.error('cloud-accounts create:', e); res.status(500).json({ error: e.message }); }
}

async function update(req, res) {
  const { id } = req.params;
  const { name, provider, s3_bucket, s3_region, s3_access_key_id, s3_secret_key,
          az_connection_string, az_container } = req.body;
  try {
    // Only update secret if a new non-masked value was provided
    const isNewSecret   = s3_secret_key && s3_secret_key !== '••••••••';
    const isNewConnStr  = az_connection_string && az_connection_string !== '••••••••';

    let q = `UPDATE cloud_accounts SET
               name=COALESCE(?,name), provider=COALESCE(?,provider),
               s3_bucket=?, s3_region=?, s3_access_key_id=?,
               az_container=?`;
    const params = [name||null, provider||null,
                    s3_bucket||null, s3_region||null, s3_access_key_id||null,
                    az_container||null];

    if (isNewSecret)  { q += ', s3_secret_key=?';        params.push(s3_secret_key); }
    if (isNewConnStr) { q += ', az_connection_string=?';  params.push(az_connection_string); }
    q += ' WHERE id=?';
    params.push(id);

    const [r] = await pool.query(q, params);
    if (!r.affectedRows) return res.status(404).json({ error: 'Not found' });
    const [[row]] = await pool.query('SELECT * FROM cloud_accounts WHERE id=?', [id]);
    res.json(mask(row));
  } catch (e) { console.error('cloud-accounts update:', e); res.status(500).json({ error: e.message }); }
}

async function remove(req, res) {
  try {
    const [r] = await pool.query('DELETE FROM cloud_accounts WHERE id=?', [req.params.id]);
    if (!r.affectedRows) return res.status(404).json({ error: 'Not found' });
    res.json({ ok: true });
  } catch (e) { console.error('cloud-accounts remove:', e); res.status(500).json({ error: e.message }); }
}

async function activate(req, res) {
  const { id } = req.params;
  try {
    await pool.query('UPDATE cloud_accounts SET is_active=0');
    await pool.query('UPDATE cloud_accounts SET is_active=1 WHERE id=?', [id]);
    const [rows] = await pool.query('SELECT * FROM cloud_accounts ORDER BY is_active DESC, created_at DESC');
    res.json(rows.map(mask));
  } catch (e) { console.error('cloud-accounts activate:', e); res.status(500).json({ error: e.message }); }
}

// Used internally by uploads controller to get active account credentials (unmasked)
async function getActiveAccount() {
  const [[row]] = await pool.query('SELECT * FROM cloud_accounts WHERE is_active=1 LIMIT 1');
  return row || null;
}

module.exports = { list, create, update, remove, activate, getActiveAccount };
