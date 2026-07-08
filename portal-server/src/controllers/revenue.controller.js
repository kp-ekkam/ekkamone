const pool = require('../db/pool');

// Grid: all projects × 12 months for a FY
async function grid(req, res) {
  const { fy_year } = req.query;
  if (!fy_year) return res.status(400).json({ error: 'fy_year required' });
  const fy = parseInt(fy_year);
  try {
    const [projects] = await pool.query(`
      SELECT p.id, p.name AS project_name, p.stage, p.tcv,
             c.name AS customer_name,
             rt.name AS revenue_type, pt.name AS project_type
      FROM projects p
      JOIN customers c ON c.id = p.customer_id
      LEFT JOIN revenue_types rt ON rt.id = p.revenue_type_id
      LEFT JOIN project_types pt ON pt.id = p.project_type_id
      ORDER BY c.name, p.name
    `);

    const [entries] = await pool.query(`
      SELECT project_id, month, fy_year, actual_amount, projected_amount
      FROM revenue_entries
      WHERE (fy_year = ? AND month BETWEEN 4 AND 12)
         OR (fy_year = ? AND month BETWEEN 1 AND 3)
    `, [fy, fy + 1]);

    const entryMap = {};
    for (const e of entries) {
      if (!entryMap[e.project_id]) entryMap[e.project_id] = {};
      entryMap[e.project_id][e.month] = {
        actual:    e.actual_amount    != null ? parseFloat(e.actual_amount)    : null,
        projected: e.projected_amount != null ? parseFloat(e.projected_amount) : null,
      };
    }

    const result = projects.map(p => ({
      ...p,
      tcv: p.tcv ? parseFloat(p.tcv) : null,
      months: entryMap[p.id] || {},
    }));

    res.json(result);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

// Upsert one cell (project × month)
async function upsert(req, res) {
  const { project_id, month, fy_year, actual_amount, projected_amount } = req.body;
  if (!project_id || !month || !fy_year) return res.status(400).json({ error: 'project_id, month, fy_year required' });
  try {
    await pool.query(`
      INSERT INTO revenue_entries (project_id, month, fy_year, actual_amount, projected_amount, created_by)
      VALUES (?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE actual_amount=VALUES(actual_amount), projected_amount=VALUES(projected_amount)
    `, [project_id, month, fy_year, actual_amount ?? null, projected_amount ?? null, req.user.id]);
    res.json({ ok: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

module.exports = { grid, upsert };
