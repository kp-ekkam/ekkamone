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

// Invoices
router.get('/:project_id/invoices',        c.listInvoices);
router.post('/:project_id/invoices',       c.createInvoice);
router.put('/:project_id/invoices/:id',    c.updateInvoice);
router.delete('/:project_id/invoices/:id', c.deleteInvoice);

// Payments
router.get('/:project_id/payments',        c.listPayments);
router.post('/:project_id/payments',       c.createPayment);
router.put('/:project_id/payments/:id',    c.updatePayment);
router.delete('/:project_id/payments/:id', c.deletePayment);

module.exports = router;
