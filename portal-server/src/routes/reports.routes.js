const router = require('express').Router();
const { kpis } = require('../controllers/reports.controller');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);
router.get('/kpis', kpis);

module.exports = router;
