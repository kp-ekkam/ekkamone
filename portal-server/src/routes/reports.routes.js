const router = require('express').Router();
const { kpis, leadSources, distribution } = require('../controllers/reports.controller');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);
router.get('/kpis', kpis);
router.get('/lead-sources', leadSources);
router.get('/distribution', distribution);

module.exports = router;
