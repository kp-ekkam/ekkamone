const router = require('express').Router();
const c = require('../controllers/clients.controller');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);
router.get('/', c.list);
router.get('/:id', c.getOne);
router.put('/:id', c.update);

module.exports = router;
