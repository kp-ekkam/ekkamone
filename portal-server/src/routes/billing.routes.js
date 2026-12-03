const router = require('express').Router();
const c = require('../controllers/billing.controller');
const { authenticate, requirePermission } = require('../middleware/auth');

const view = requirePermission('view_billing');
const edit = requirePermission('edit_billing');

router.use(authenticate);

router.get('/summary',              view, c.summary);
router.get('/project/:projectId',   view, c.projectBillingHandler);

// Reports
router.get('/reports/collections',  view, c.collectionsReport);
router.get('/reports/po-balance',   view, c.poBalanceReport);

// POs (commitments)
router.get('/pos',                  view, c.listPOs);
router.get('/pos/:id',              view, c.getPO);
router.post('/pos',                 edit, c.savePO);
router.put('/pos/:id',              edit, c.savePO);
router.delete('/pos/:id',           edit, c.deletePO);
router.get('/open-lines',           view, c.openLines);

// Invoices
router.get('/invoices',             view, c.listInvoices);
router.get('/invoices/:id',         view, c.getInvoice);
router.post('/invoices',            edit, c.saveInvoice);
router.put('/invoices/:id',         edit, c.saveInvoice);
router.delete('/invoices/:id',      edit, c.deleteInvoice);

// Payments
router.post('/invoices/:id/payments',  edit, c.savePayment);
router.put('/payments/:paymentId',     edit, c.savePayment);
router.delete('/payments/:paymentId',  edit, c.deletePayment);

module.exports = router;
