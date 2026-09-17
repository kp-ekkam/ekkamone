const pool = require('../db/pool');

// Grid: all projects × 12 months for a FY
async function grid(req, res) {
  const { fy_year } = req.query;
  if (!fy_year) return res.status(400).json({ error: 'fy_year required' });
  const fy = parseInt(fy_year);
  // Calendar year for a FY month
  function calYear(month) { return month >= 4 ? fy : fy + 1; }
  function monthStart(month) { return new Date(calYear(month), month - 1, 1); }
  function monthEnd(month)   { return new Date(calYear(month), month, 0); }

  const FY_MONTHS = [4,5,6,7,8,9,10,11,12,1,2,3];

  try {
    const [projects] = await pool.query(`
      SELECT p.id, p.name AS project_name, p.stage, p.tcv, p.start_date, p.end_date,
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

    const result = projects.map(p => {
      const tcv = p.tcv ? parseFloat(p.tcv) : null;
      const start = p.start_date ? new Date(p.start_date) : null;
      const end   = p.end_date   ? new Date(p.end_date)   : null;

      // ACV = TCV / contract years (min 1 year)
      let monthlyACV = null;
      if (tcv && start) {
        const years = end && end > start
          ? Math.max(1, (end - start) / (1000 * 60 * 60 * 24 * 365))
          : 1;
        monthlyACV = Math.round(tcv / years / 12);
      }

      const months = { ...(entryMap[p.id] || {}) };
      const computed = {};
      if (monthlyACV) {
        for (const month of FY_MONTHS) {
          if (months[month]) continue; // has an actual/projected entry
          const mStart = monthStart(month);
          const mEnd   = monthEnd(month);
          const activeStart = !start || start <= mEnd;
          const activeEnd   = !end   || end   >= mStart;
          if (activeStart && activeEnd) {
            months[month]   = { actual: null, projected: monthlyACV };
            computed[month] = true;
          }
        }
      }

      return {
        ...p, tcv, start_date: p.start_date, end_date: p.end_date,
        months, computed,
      };
    });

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
