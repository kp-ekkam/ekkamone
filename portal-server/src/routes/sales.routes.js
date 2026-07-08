const router = require('express').Router();
const { pipeline, leaderboard, funnel, updateStage } = require('../controllers/sales.controller');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);
router.get('/pipeline',    pipeline);
router.get('/leaderboard', leaderboard);
router.get('/funnel',      funnel);
router.put('/pipeline/:id', updateStage);

module.exports = router;
