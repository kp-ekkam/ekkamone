const router = require('express').Router();
const { summary } = require('../controllers/pl.controller');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);
router.get('/summary', summary);

module.exports = router;
