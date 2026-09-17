const router = require('express').Router();
const c = require('../controllers/rbac.controller');
const { authenticate, requireRole } = require('../middleware/auth');

router.use(authenticate);

router.get('/permissions',               c.listPermissions);
router.get('/my-permissions',            c.myPermissions);
router.get('/roles',                     requireRole('admin'), c.listRoles);
router.post('/roles',                    requireRole('admin'), c.createRole);
router.put('/roles/:name/permissions',   requireRole('admin'), c.setRolePermissions);
router.delete('/roles/:name',            requireRole('admin'), c.deleteRole);

module.exports = router;
