const router = require('express').Router();
const { authenticate, requireRole } = require('../middleware/auth');
const c = require('../controllers/import.controller');

router.use(authenticate);
router.use(requireRole('admin', 'finance'));

router.post('/customers',       c.importCustomers);
router.post('/employees',       c.importEmployees);
router.post('/projects',        c.importProjects);
router.post('/revenue',         c.importRevenue);
router.post('/salaries',        c.importSalaries);
router.post('/expenses',        c.importExpenses);
router.post('/delivery-tasks',  c.importDeliveryTasks);

module.exports = router;
