const router = require('express').Router();
const c = require('../controllers/expenses.controller');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);
router.get('/grid', c.grid);
router.put('/salary', c.upsertSalary);
router.put('/entry', c.upsertEntry);
router.get('/line-items', c.listLineItems);
router.post('/line-items', c.createLineItem);
router.put('/line-items/:id', c.updateLineItem);

module.exports = router;
