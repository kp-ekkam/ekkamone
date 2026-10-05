const router = require('express').Router();
const { uploadFile, listFiles, downloadFile, deleteFile } = require('../controllers/uploads.controller');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);

// List files for an entity
router.get('/:projectId/:entityType/:entityId', listFiles);

// Upload a file
router.post('/:projectId/:entityType/:entityId', uploadFile);

// Download / get presigned URL
router.get('/download/:id', downloadFile);

// Delete a file
router.delete('/:id', deleteFile);

module.exports = router;
