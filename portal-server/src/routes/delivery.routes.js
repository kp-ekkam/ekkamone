const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/delivery.controller');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);

router.get('/projects',               ctrl.listProjects);
router.get('/all-tasks',              ctrl.listAllTasks);
router.get('/employees',              ctrl.listAllEmployees);
router.get('/:projectId/tasks',       ctrl.listTasks);
router.post('/:projectId/tasks',      ctrl.createTask);
router.put('/tasks/:id',              ctrl.updateTask);
router.delete('/tasks/:id',           ctrl.deleteTask);
router.get('/tasks/:id/updates',      ctrl.listUpdates);
router.post('/tasks/:id/updates',     ctrl.addUpdate);
router.get('/:projectId/employees',   ctrl.listEmployees);

module.exports = router;
