const pool = require('../db/pool');

async function list(req, res) {
  try {
    const [rows] = await pool.query(
      `SELECT c.*, u.name AS account_manager_name
       FROM clients c
       LEFT JOIN users u ON c.account_manager_id = u.id
       ORDER BY c.company_name`
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
}

async function getOne(req, res) {
  try {
    const [rows] = await pool.query(
      `SELECT c.*, u.name AS account_manager_name
       FROM clients c LEFT JOIN users u ON c.account_manager_id = u.id
       WHERE c.id = ?`,
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Client not found' });
    const [revenue] = await pool.query(
      'SELECT * FROM revenue_entries WHERE client_id = ? ORDER BY fy_year DESC, month DESC',
      [req.params.id]
    );
    res.json({ ...rows[0], revenue });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
}

async function update(req, res) {
  const { id } = req.params;
  const { company_name, contact_name, contact_email, contact_phone,
          contract_start, contract_end, contract_value, contract_type,
          account_manager_id, status, notes } = req.body;
  try {
    const [result] = await pool.query(
      `UPDATE clients SET
         company_name       = COALESCE(?, company_name),
         contact_name       = ?,
         contact_email      = ?,
         contact_phone      = ?,
         contract_start     = ?,
         contract_end       = ?,
         contract_value     = ?,
         contract_type      = COALESCE(?, contract_type),
         account_manager_id = ?,
         status             = COALESCE(?, status),
         notes              = ?
       WHERE id = ?`,
      [company_name, contact_name??null, contact_email??null, contact_phone??null,
       contract_start??null, contract_end??null, contract_value??null,
       contract_type, account_manager_id??null, status, notes??null, id]
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Client not found' });
    const [rows] = await pool.query('SELECT * FROM clients WHERE id = ?', [id]);
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
}

module.exports = { list, getOne, update };
