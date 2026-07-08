const router = require('express').Router();
const { listUsers, createUser, updateUser, resetPassword } = require('../controllers/users.controller');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);
router.get('/', listUsers);
router.post('/', createUser);
router.put('/:id', updateUser);
router.post('/:id/reset-password', resetPassword);

module.exports = router;
