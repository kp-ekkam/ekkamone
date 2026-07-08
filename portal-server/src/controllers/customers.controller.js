const pool = require('../db/pool');

async function list(req, res) {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM customers ORDER BY name'
    );
    res.json(rows);
  } catch { res.status(500).json({ error: 'Server error' }); }
}

async function create(req, res) {
  const { name, industry, contact_name, contact_email, contact_phone, notes } = req.body;
  if (!name) return res.status(400).json({ error: 'name is required' });
  try {
    const [r] = await pool.query(
      'INSERT INTO customers (name, industry, contact_name, contact_email, contact_phone, notes) VALUES (?,?,?,?,?,?)',
      [name, industry||null, contact_name||null, contact_email||null, contact_phone||null, notes||null]
    );
    const [[row]] = await pool.query('SELECT * FROM customers WHERE id=?', [r.insertId]);
    res.status(201).json(row);
  } catch { res.status(500).json({ error: 'Server error' }); }
}

async function update(req, res) {
  const { name, industry, contact_name, contact_email, contact_phone, notes, status } = req.body;
  try {
    const [r] = await pool.query(
      `UPDATE customers SET name=COALESCE(?,name), industry=?, contact_name=?, contact_email=?, contact_phone=?, notes=?, status=COALESCE(?,status) WHERE id=?`,
      [name, industry||null, contact_name||null, contact_email||null, contact_phone||null, notes||null, status, req.params.id]
    );
    if (!r.affectedRows) return res.status(404).json({ error: 'Not found' });
    const [[row]] = await pool.query('SELECT * FROM customers WHERE id=?', [req.params.id]);
    res.json(row);
  } catch { res.status(500).json({ error: 'Server error' }); }
}

module.exports = { list, create, update };
