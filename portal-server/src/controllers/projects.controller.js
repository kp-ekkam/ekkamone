const pool = require('../db/pool');

// Loaded from DB; used as in-memory cache after first getLookups call
let _validStages = ['prospect', 'won', 'lost'];

async function getValidStages() {
  try {
    const [rows] = await pool.query('SELECT code FROM project_stages ORDER BY sort_order');
    if (rows.length) _validStages = rows.map(r => r.code);
  } catch { /* use default */ }
  return _validStages;
}

const PROJECT_SELECT = `
  SELECT p.*,
         c.name  AS customer_name,
         c.deal_source AS customer_deal_source,
         c.distributor AS customer_distributor,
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

async function get(req, res) {
  try {
    const [[row]] = await pool.query(PROJECT_SELECT + ' WHERE p.id = ?', [req.params.id]);
    if (!row) return res.status(404).json({ error: 'Project not found' });
    res.json(row);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

async function create(req, res) {
  const {
    customer_id, name, revenue_type_id, project_type_id, cloud_provider,
    funding_tags, distributor,
    stage, tcv, start_date, end_date, notes, lead_gen_date,
    account_owner_id, sourced_by_id, deal_source, probability, close_date,
  } = req.body;
  if (!customer_id || !name) return res.status(400).json({ error: 'customer_id and name are required' });

  const validStages = await getValidStages();
  const finalStage = validStages.includes(stage) ? stage : 'prospect';

  try {
    const [r] = await pool.query(
      `INSERT INTO projects
         (customer_id, name, revenue_type_id, project_type_id, cloud_provider,
          funding_tags, distributor,
          stage, tcv, start_date, end_date, notes, lead_gen_date,
          account_owner_id, sourced_by_id, deal_source, probability, close_date)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [customer_id, name, revenue_type_id||null, project_type_id||null, cloud_provider||null,
       funding_tags||null, distributor||null,
       finalStage,
       tcv||null, start_date||null, end_date||null, notes||null, lead_gen_date||null,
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
    funding_tags, distributor,
    stage, tcv, start_date, end_date, notes, lead_gen_date,
    account_owner_id, sourced_by_id, deal_source, probability, close_date, lost_reason,
  } = req.body;
  const id = req.params.id;

  try {
    const [[prev]] = await pool.query('SELECT stage FROM projects WHERE id=?', [id]);
    if (!prev) return res.status(404).json({ error: 'Not found' });

    const validStages = await getValidStages();
    const finalStage = (stage && validStages.includes(stage)) ? stage : prev.stage;

    await pool.query(
      `UPDATE projects SET
         customer_id      = COALESCE(?, customer_id),
         name             = COALESCE(?, name),
         revenue_type_id  = ?,
         project_type_id  = ?,
         cloud_provider   = ?,
         funding_tags     = ?,
         distributor      = COALESCE(?, distributor),
         stage            = ?,
         tcv              = ?,
         start_date       = ?,
         end_date         = ?,
         notes            = ?,
         lead_gen_date    = ?,
         account_owner_id = ?,
         sourced_by_id    = ?,
         deal_source      = COALESCE(?, deal_source),
         probability      = ?,
         close_date       = ?,
         lost_reason      = ?
       WHERE id = ?`,
      [customer_id||null, name||null, revenue_type_id||null, project_type_id||null,
       cloud_provider||null,
       funding_tags||null, distributor||null,
       finalStage,
       tcv||null, start_date||null, end_date||null, notes||null, lead_gen_date||null,
       account_owner_id||null, sourced_by_id||null, deal_source||null,
       probability??null, close_date||null, lost_reason||null,
       id]
    );

    if (finalStage !== prev.stage) {
      await pool.query(
        `INSERT INTO deal_stage_history (project_id, from_stage, to_stage, changed_by_id)
         VALUES (?,?,?,?)`,
        [id, prev.stage, finalStage, req.user?.id || null]
      );
    }

    const [[row]] = await pool.query(PROJECT_SELECT + ' WHERE p.id = ?', [id]);
    res.json(row);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

// POST /api/projects/bulk — { customer_id, projects: [{ name, revenue_type_id, ... }] }
async function createBulk(req, res) {
  const { customer_id, projects } = req.body;
  if (!customer_id) return res.status(400).json({ error: 'customer_id is required' });
  if (!Array.isArray(projects) || !projects.length) return res.status(400).json({ error: 'At least one project is required' });
  const missing = projects.findIndex(p => !p.name || !String(p.name).trim());
  if (missing >= 0) return res.status(400).json({ error: `Row ${missing + 1}: project name is required` });

  const validStages = await getValidStages();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const ids = [];
    for (const p of projects) {
      const [r] = await conn.query(
        `INSERT INTO projects
           (customer_id, name, revenue_type_id, project_type_id, cloud_provider,
            funding_tags, stage, tcv, start_date, end_date)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [customer_id, String(p.name).trim(), p.revenue_type_id||null, p.project_type_id||null,
         p.cloud_provider||null, p.incentive||null,
         validStages.includes(p.stage) ? p.stage : 'prospect',
         p.tcv||null, p.start_date||null, p.end_date||null]
      );
      ids.push(r.insertId);
    }
    await conn.commit();
    const [rows] = await pool.query(PROJECT_SELECT + ' WHERE p.id IN (?)', [ids]);
    res.status(201).json(rows);
  } catch (err) {
    await conn.rollback();
    console.error('projects createBulk:', err);
    res.status(500).json({ error: 'Server error' });
  } finally {
    conn.release();
  }
}

async function remove(req, res) {
  const [r] = await pool.query('DELETE FROM projects WHERE id=?', [req.params.id]);
  if (!r.affectedRows) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
}

async function getLookups(req, res) {
  try {
    const [[rts], [pts], [custs], [emps], [stages], [ds]] = await Promise.all([
      pool.query('SELECT * FROM revenue_types ORDER BY sort_order, name'),
      pool.query('SELECT * FROM project_types ORDER BY sort_order, name'),
      pool.query('SELECT id, name FROM customers WHERE status=? ORDER BY name', ['active']),
      pool.query('SELECT id, name FROM employees WHERE status=? ORDER BY name', ['active']),
      pool.query('SELECT code, label, sort_order FROM project_stages ORDER BY sort_order'),
      pool.query('SELECT * FROM deal_sources ORDER BY sort_order, name'),
    ]);
    _validStages = stages.map(s => s.code);
    res.json({ revenue_types: rts, project_types: pts, customers: custs, employees: emps, project_stages: stages, deal_sources: ds });
  } catch { res.status(500).json({ error: 'Server error' }); }
}

const LOOKUP_TABLES = { revenue_types: true, project_types: true, deal_sources: true };

async function upsertLookup(req, res) {
  const { table } = req.params;
  if (!LOOKUP_TABLES[table]) return res.status(400).json({ error: 'Invalid table' });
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
  if (!LOOKUP_TABLES[table]) return res.status(400).json({ error: 'Invalid table' });
  try {
    await pool.query(`DELETE FROM ${table} WHERE id=?`, [id]);
    res.json({ ok: true });
  } catch { res.status(500).json({ error: 'Server error' }); }
}

module.exports = { list, get, create, createBulk, update, remove, getLookups, upsertLookup, deleteLookup };
