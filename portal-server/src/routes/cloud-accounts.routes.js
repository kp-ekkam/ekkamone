const router = require('express').Router();
const ctrl = require('../controllers/cloud-accounts.controller');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);
router.get('/',             ctrl.list);
router.post('/',            ctrl.create);
router.put('/:id',          ctrl.update);
router.delete('/:id',       ctrl.remove);
router.post('/:id/activate', ctrl.activate);

module.exports = router;
