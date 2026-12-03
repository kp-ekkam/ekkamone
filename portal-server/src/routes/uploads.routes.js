const router = require('express').Router();
const { uploadFile, listFiles, downloadFile, deleteFile } = require('../controllers/uploads.controller');
const { authenticate, requirePermission } = require('../middleware/auth');

router.use(authenticate);

// Billing documents (PO / invoice PDFs) — not tied to a single project.
// Declared before the project routes so "/entity/..." isn't read as a project id.
const billingEntity = (req, res, next) =>
  ['po', 'invoice'].includes(req.params.entityType) ? next() : res.status(400).json({ error: 'Invalid entity type' });
router.get('/entity/:entityType/:entityId',  billingEntity, requirePermission('view_billing'), listFiles);
router.post('/entity/:entityType/:entityId', billingEntity, requirePermission('edit_billing'), uploadFile);

// Download / get presigned URL
router.get('/download/:id', downloadFile);

// List files for an entity
router.get('/:projectId/:entityType/:entityId', listFiles);

// Upload a file
router.post('/:projectId/:entityType/:entityId', uploadFile);

// Delete a file
router.delete('/:id', deleteFile);

module.exports = router;
