const router = require('express').Router();
const c = require('../controllers/revenue.controller');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);
router.get('/grid', c.grid);
router.put('/grid', c.upsert);

module.exports = router;
