const pool = require('../db/pool');

async function list(req, res) {
  try {
    const [rows] = await pool.query('SELECT * FROM employees ORDER BY sort_order, name');
    const canSeeCTC = req.user && ['admin', 'finance'].includes(req.user.role);
    const result = canSeeCTC ? rows : rows.map(r => ({ ...r, annual_ctc: null }));
    res.json(result);
  } catch { res.status(500).json({ error: 'Server error' }); }
}

async function create(req, res) {
  const { name, designation, role_type, annual_ctc, join_date, exit_date, sort_order, is_tbh } = req.body;
  if (!name) return res.status(400).json({ error: 'name is required' });
  try {
    const [r] = await pool.query(
      'INSERT INTO employees (name, designation, role_type, annual_ctc, join_date, exit_date, sort_order, is_tbh) VALUES (?,?,?,?,?,?,?,?)',
      [name, designation||null, role_type||'regular', annual_ctc||null, join_date||null, exit_date||null, sort_order||0, is_tbh ? 1 : 0]
    );
    const [[row]] = await pool.query('SELECT * FROM employees WHERE id=?', [r.insertId]);
    res.status(201).json(row);
  } catch { res.status(500).json({ error: 'Server error' }); }
}

async function update(req, res) {
  const { name, designation, role_type, annual_ctc, join_date, exit_date, status, sort_order, is_tbh } = req.body;
  try {
    await pool.query(
      `UPDATE employees SET name=COALESCE(?,name), designation=?, role_type=COALESCE(?,role_type),
       annual_ctc=?, join_date=?, exit_date=?, status=COALESCE(?,status), sort_order=COALESCE(?,sort_order),
       is_tbh=COALESCE(?,is_tbh)
       WHERE id=?`,
      [name, designation||null, role_type, annual_ctc||null, join_date||null, exit_date||null, status, sort_order,
       is_tbh != null ? (is_tbh ? 1 : 0) : null, req.params.id]
    );
    const [[row]] = await pool.query('SELECT * FROM employees WHERE id=?', [req.params.id]);
    if (!row) return res.status(404).json({ error: 'Not found' });
    res.json(row);
  } catch { res.status(500).json({ error: 'Server error' }); }
}

module.exports = { list, create, update };
