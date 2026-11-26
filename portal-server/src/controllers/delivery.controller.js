const pool = require('../db/pool');

// GET /api/delivery/projects — active (non-lost) projects
async function listProjects(req, res) {
  try {
    const [rows] = await pool.query(`
      SELECT p.id, p.name, p.stage, p.start_date, p.end_date,
             c.name AS customer_name
      FROM projects p
      JOIN customers c ON c.id = p.customer_id
      WHERE p.stage NOT IN ('lost')
      ORDER BY p.stage = 'won' DESC, c.name, p.name
    `);
    res.json(rows);
  } catch (e) { console.error('delivery listProjects:', e); res.status(500).json({ error: e.message }); }
}

// GET /api/delivery/:projectId/tasks
async function listTasks(req, res) {
  const { projectId } = req.params;
  try {
    const [rows] = await pool.query(`
      SELECT t.*,
             e.name AS assigned_to_name,
             u.name AS created_by_name,
             (SELECT COUNT(*) FROM delivery_updates du WHERE du.task_id = t.id) AS update_count
      FROM delivery_tasks t
      LEFT JOIN employees e ON e.id = t.assigned_to
      LEFT JOIN users u     ON u.id = t.created_by
      WHERE t.project_id = ?
      ORDER BY t.sort_order, t.created_at
    `, [projectId]);
    res.json(rows);
  } catch (e) { console.error('delivery listTasks:', e); res.status(500).json({ error: e.message }); }
}

// POST /api/delivery/:projectId/tasks
async function createTask(req, res) {
  const { projectId } = req.params;
  const { title, description, status = 'todo', priority = 'medium', assigned_to, eta_date } = req.body;
  if (!title) return res.status(400).json({ error: 'title is required' });
  try {
    const [[{ maxSort }]] = await pool.query(
      'SELECT COALESCE(MAX(sort_order), 0) AS maxSort FROM delivery_tasks WHERE project_id = ? AND status = ?',
      [projectId, status]
    );
    const [r] = await pool.query(`
      INSERT INTO delivery_tasks (project_id, title, description, status, priority, assigned_to, eta_date, sort_order, created_by)
      VALUES (?,?,?,?,?,?,?,?,?)
    `, [projectId, title, description || null, status, priority,
        assigned_to || null, eta_date || null, maxSort + 1, req.user?.id || null]);
    const [[row]] = await pool.query(`
      SELECT t.*, e.name AS assigned_to_name, 0 AS update_count
      FROM delivery_tasks t LEFT JOIN employees e ON e.id = t.assigned_to
      WHERE t.id = ?
    `, [r.insertId]);
    res.status(201).json(row);
  } catch (e) { console.error('delivery createTask:', e); res.status(500).json({ error: e.message }); }
}

// PUT /api/delivery/tasks/:id
async function updateTask(req, res) {
  const { id } = req.params;
  const { title, description, status, priority, assigned_to, eta_date } = req.body;
  try {
    const [r] = await pool.query(`
      UPDATE delivery_tasks SET
        title       = COALESCE(?, title),
        description = ?,
        status      = COALESCE(?, status),
        priority    = COALESCE(?, priority),
        assigned_to = ?,
        eta_date    = ?
      WHERE id = ?
    `, [title || null, description ?? null, status || null, priority || null,
        assigned_to || null, eta_date || null, id]);
    if (!r.affectedRows) return res.status(404).json({ error: 'Not found' });
    const [[row]] = await pool.query(`
      SELECT t.*, e.name AS assigned_to_name,
             (SELECT COUNT(*) FROM delivery_updates du WHERE du.task_id = t.id) AS update_count
      FROM delivery_tasks t LEFT JOIN employees e ON e.id = t.assigned_to
      WHERE t.id = ?
    `, [id]);
    res.json(row);
  } catch (e) { console.error('delivery updateTask:', e); res.status(500).json({ error: e.message }); }
}

// DELETE /api/delivery/tasks/:id
async function deleteTask(req, res) {
  try {
    const [r] = await pool.query('DELETE FROM delivery_tasks WHERE id = ?', [req.params.id]);
    if (!r.affectedRows) return res.status(404).json({ error: 'Not found' });
    res.json({ ok: true });
  } catch (e) { console.error('delivery deleteTask:', e); res.status(500).json({ error: e.message }); }
}

// GET /api/delivery/tasks/:id/updates
async function listUpdates(req, res) {
  try {
    const [rows] = await pool.query(`
      SELECT du.*, u.name AS posted_by_name
      FROM delivery_updates du
      LEFT JOIN users u ON u.id = du.posted_by
      WHERE du.task_id = ?
      ORDER BY du.created_at DESC
    `, [req.params.id]);
    res.json(rows);
  } catch (e) { console.error('delivery listUpdates:', e); res.status(500).json({ error: e.message }); }
}

// POST /api/delivery/tasks/:id/updates
async function addUpdate(req, res) {
  const { note } = req.body;
  if (!note?.trim()) return res.status(400).json({ error: 'note is required' });
  try {
    const [r] = await pool.query(
      'INSERT INTO delivery_updates (task_id, note, posted_by) VALUES (?,?,?)',
      [req.params.id, note.trim(), req.user?.id || null]
    );
    const [[row]] = await pool.query(`
      SELECT du.*, u.name AS posted_by_name
      FROM delivery_updates du LEFT JOIN users u ON u.id = du.posted_by
      WHERE du.id = ?
    `, [r.insertId]);
    res.status(201).json(row);
  } catch (e) { console.error('delivery addUpdate:', e); res.status(500).json({ error: e.message }); }
}

const ACTIVE_EMP_SQL_TBH      = "SELECT id, name, designation FROM employees WHERE status = 'active' AND is_tbh = 0 ORDER BY name";
const ACTIVE_EMP_SQL_FALLBACK = "SELECT id, name, designation FROM employees WHERE status = 'active' ORDER BY name";

async function queryActiveEmployees() {
  try {
    const [rows] = await pool.query(ACTIVE_EMP_SQL_TBH);
    return rows;
  } catch {
    // is_tbh column not yet added — fall back until migration is run
    const [rows] = await pool.query(ACTIVE_EMP_SQL_FALLBACK);
    return rows;
  }
}

// GET /api/delivery/:projectId/employees — for assignee dropdown (per-project, kept for compat)
async function listEmployees(req, res) {
  try { res.json(await queryActiveEmployees()); }
  catch (e) { res.status(500).json({ error: e.message }); }
}

// GET /api/delivery/employees — global employee list (excludes TBH once migration is run)
async function listAllEmployees(req, res) {
  try { res.json(await queryActiveEmployees()); }
  catch (e) { res.status(500).json({ error: e.message }); }
}

// GET /api/delivery/all-tasks — all tasks across all active projects
async function listAllTasks(req, res) {
  try {
    const [rows] = await pool.query(`
      SELECT t.*,
             p.name        AS project_name,
             p.stage,
             c.name        AS customer_name,
             e.name        AS assigned_to_name,
             (SELECT COUNT(*) FROM delivery_updates du WHERE du.task_id = t.id) AS update_count
      FROM delivery_tasks t
      JOIN projects  p ON p.id = t.project_id
      JOIN customers c ON c.id = p.customer_id
      LEFT JOIN employees e ON e.id = t.assigned_to
      WHERE p.stage NOT IN ('lost')
      ORDER BY p.stage = 'won' DESC, c.name, p.name, t.sort_order, t.created_at
    `);
    res.json(rows);
  } catch (e) { console.error('delivery listAllTasks:', e); res.status(500).json({ error: e.message }); }
}

module.exports = {
  listProjects, listTasks, createTask, updateTask, deleteTask,
  listUpdates, addUpdate, listEmployees, listAllEmployees, listAllTasks,
};
