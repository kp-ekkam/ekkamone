const router = require('express').Router();
const c = require('../controllers/projects.controller');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);
router.get('/lookups', c.getLookups);
router.post('/lookups/:table', c.upsertLookup);
router.delete('/lookups/:table/:id', c.deleteLookup);
router.get('/', c.list);
router.get('/:id', c.get);
router.post('/', c.create);
router.post('/bulk', c.createBulk);
router.put('/:id', c.update);
router.delete('/:id', c.remove);

module.exports = router;
