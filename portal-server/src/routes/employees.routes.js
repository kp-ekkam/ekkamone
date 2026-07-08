const router = require('express').Router();
const c = require('../controllers/employees.controller');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);
router.get('/', c.list);
router.post('/', c.create);
router.put('/:id', c.update);

module.exports = router;
