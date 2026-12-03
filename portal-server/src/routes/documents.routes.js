const router = require('express').Router({ mergeParams: true });
const c = require('../controllers/documents.controller');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);

// Project document summary
router.get('/:project_id/summary',   c.projectDocSummary);

// Proposals
router.get('/:project_id/proposals',        c.listProposals);
router.post('/:project_id/proposals',       c.createProposal);
router.put('/:project_id/proposals/:id',    c.updateProposal);
router.delete('/:project_id/proposals/:id', c.deleteProposal);

// SOW / Contracts
router.get('/:project_id/sow',        c.listSOW);
router.post('/:project_id/sow',       c.createSOW);
router.put('/:project_id/sow/:id',    c.updateSOW);
router.delete('/:project_id/sow/:id', c.deleteSOW);

// Invoices & payments moved to /api/billing (PO-based tracking)

module.exports = router;
