const pool = require('../db/pool');

const PROJECT_SELECT = `
  SELECT p.*,
         c.name  AS customer_name,
         rt.name AS revenue_type,
         pt.name AS project_type,
         ow.name AS account_owner,
         sb.name AS sourced_by
  FROM projects p
  JOIN customers c          ON c.id  = p.customer_id
  LEFT JOIN revenue_types rt ON rt.id = p.revenue_type_id
  LEFT JOIN project_types pt ON pt.id = p.project_type_id
  LEFT JOIN employees ow     ON ow.id = p.account_owner_id
  LEFT JOIN employees sb     ON sb.id = p.sourced_by_id
`;

async function list(req, res) {
  const { customer_id } = req.query;
  let q = PROJECT_SELECT;
  const params = [];
  if (customer_id) { q += ' WHERE p.customer_id = ?'; params.push(customer_id); }
  q += ' ORDER BY c.name, p.name';
  try {
    const [rows] = await pool.query(q, params);
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

async function create(req, res) {
  const {
    customer_id, name, revenue_type_id, project_type_id, cloud_provider,
    pipeline_stage, stage, tcv, start_date, end_date, notes,
    account_owner_id, sourced_by_id, deal_source, probability, close_date,
  } = req.body;
  if (!customer_id || !name) return res.status(400).json({ error: 'customer_id and name are required' });

  const ps = pipeline_stage || (stage === 'customer' ? 'won' : 'prospect');
  const derivedStage = ps === 'won' ? 'customer' : 'prospect';

  try {
    const [r] = await pool.query(
      `INSERT INTO projects
         (customer_id, name, revenue_type_id, project_type_id, cloud_provider, stage, pipeline_stage,
          tcv, start_date, end_date, notes,
          account_owner_id, sourced_by_id, deal_source, probability, close_date)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [customer_id, name, revenue_type_id||null, project_type_id||null, cloud_provider||null,
       derivedStage, ps,
       tcv||null, start_date||null, end_date||null, notes||null,
       account_owner_id||null, sourced_by_id||null, deal_source||null,
       probability??null, close_date||null]
    );
    const [[row]] = await pool.query(PROJECT_SELECT + ' WHERE p.id = ?', [r.insertId]);
    res.status(201).json(row);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

async function update(req, res) {
  const {
    customer_id, name, revenue_type_id, project_type_id, cloud_provider,
    pipeline_stage, stage, tcv, start_date, end_date, notes,
    account_owner_id, sourced_by_id, deal_source, probability, close_date, lost_reason,
  } = req.body;
  const id = req.params.id;

  try {
    const [[prev]] = await pool.query('SELECT pipeline_stage FROM projects WHERE id=?', [id]);
    if (!prev) return res.status(404).json({ error: 'Not found' });

    const ps = pipeline_stage ?? prev.pipeline_stage;
    const derivedStage = ps === 'won' ? 'customer' : 'prospect';

    await pool.query(
      `UPDATE projects SET
         customer_id      = COALESCE(?, customer_id),
         name             = COALESCE(?, name),
         revenue_type_id  = ?,
         project_type_id  = ?,
         cloud_provider   = ?,
         pipeline_stage   = ?,
         stage            = ?,
         tcv              = ?,
         start_date       = ?,
         end_date         = ?,
         notes            = ?,
         account_owner_id = ?,
         sourced_by_id    = ?,
         deal_source      = ?,
         probability      = ?,
         close_date       = ?,
         lost_reason      = ?
       WHERE id = ?`,
      [customer_id||null, name||null, revenue_type_id||null, project_type_id||null,
       cloud_provider||null,
       ps, derivedStage, tcv||null, start_date||null, end_date||null, notes||null,
       account_owner_id||null, sourced_by_id||null, deal_source||null,
       probability??null, close_date||null, lost_reason||null,
       id]
    );

    // Log stage change
    if (pipeline_stage && pipeline_stage !== prev.pipeline_stage) {
      await pool.query(
        `INSERT INTO deal_stage_history (project_id, from_stage, to_stage, changed_by_id)
         VALUES (?,?,?,?)`,
        [id, prev.pipeline_stage, pipeline_stage, req.user?.id || null]
      );
    }

    const [[row]] = await pool.query(PROJECT_SELECT + ' WHERE p.id = ?', [id]);
    res.json(row);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

async function remove(req, res) {
  const [r] = await pool.query('DELETE FROM projects WHERE id=?', [req.params.id]);
  if (!r.affectedRows) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
}

async function getLookups(req, res) {
  try {
    const [[rts], [pts], [custs], [emps]] = await Promise.all([
      pool.query('SELECT * FROM revenue_types ORDER BY sort_order, name'),
      pool.query('SELECT * FROM project_types ORDER BY sort_order, name'),
      pool.query('SELECT id, name FROM customers WHERE status=? ORDER BY name', ['active']),
      pool.query('SELECT id, name FROM employees WHERE status=? ORDER BY name', ['active']),
    ]);
    res.json({ revenue_types: rts, project_types: pts, customers: custs, employees: emps });
  } catch { res.status(500).json({ error: 'Server error' }); }
}

async function upsertLookup(req, res) {
  const { table } = req.params;
  const allowed = { revenue_types: true, project_types: true };
  if (!allowed[table]) return res.status(400).json({ error: 'Invalid table' });
  const { name } = req.body;
  if (!name) return res.status(400).json({ error: 'name required' });
  try {
    await pool.query(`INSERT INTO ${table} (name) VALUES (?) ON DUPLICATE KEY UPDATE name=name`, [name]);
    const [rows] = await pool.query(`SELECT * FROM ${table} ORDER BY sort_order, name`);
    res.json(rows);
  } catch { res.status(500).json({ error: 'Server error' }); }
}

async function deleteLookup(req, res) {
  const { table, id } = req.params;
  const allowed = { revenue_types: true, project_types: true };
  if (!allowed[table]) return res.status(400).json({ error: 'Invalid table' });
  try {
    await pool.query(`DELETE FROM ${table} WHERE id=?`, [id]);
    res.json({ ok: true });
  } catch { res.status(500).json({ error: 'Server error' }); }
}

module.exports = { list, create, update, remove, getLookups, upsertLookup, deleteLookup };
