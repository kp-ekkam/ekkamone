const router = require('express').Router();
const { getSettings, updateSettings } = require('../controllers/settings.controller');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);
router.get('/',  getSettings);
router.put('/',  updateSettings);

module.exports = router;
