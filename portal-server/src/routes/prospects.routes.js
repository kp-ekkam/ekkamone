const router = require('express').Router();
const c = require('../controllers/prospects.controller');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);
router.get('/stages', (req, res) => res.json(c.STAGES));
router.get('/types',  (req, res) => res.json(c.OPP_TYPES));
router.get('/', c.list);
router.get('/:id', c.getOne);
router.post('/', c.create);
router.put('/:id', c.update);
router.post('/:id/convert', c.convertToClient);

module.exports = router;
