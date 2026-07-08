const pool = require('../db/pool');

const STAGES   = ['Qualified Lead','Proposal Sent','Negotiation','Won','Lost'];
const OPP_TYPES = [
  'Cloud Consulting','Cloud Migration','Cloud Greenfield Implementation',
  'Data Engineering & Analytics','Application Development',
  'Managed Services - Infra','Platform Services',
];

async function list(req, res) {
  const { stage, opportunity_type } = req.query;
  let q = 'SELECT * FROM prospects WHERE 1=1';
  const params = [];
  if (stage)            { q += ' AND stage = ?';            params.push(stage); }
  if (opportunity_type) { q += ' AND opportunity_type = ?'; params.push(opportunity_type); }
  q += ' ORDER BY updated_at DESC';
  try {
    const [rows] = await pool.query(q, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
}

async function getOne(req, res) {
  try {
    const [rows] = await pool.query('SELECT * FROM prospects WHERE id = ?', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    const [history] = await pool.query(
      'SELECT * FROM prospect_stage_history WHERE prospect_id = ? ORDER BY changed_at',
      [req.params.id]
    );
    res.json({ ...rows[0], history });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
}

async function create(req, res) {
  const { company_name, contact_name, contact_email, contact_phone,
          opportunity_title, opportunity_type, estimated_value,
          expected_close_date, stage, source, notes } = req.body;
  if (!company_name || !opportunity_title || !opportunity_type) {
    return res.status(400).json({ error: 'company_name, opportunity_title, and opportunity_type are required' });
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const initialStage = stage || 'Qualified Lead';
    const [result] = await conn.query(
      `INSERT INTO prospects
         (company_name, contact_name, contact_email, contact_phone,
          opportunity_title, opportunity_type, estimated_value,
          expected_close_date, stage, source, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [company_name, contact_name||null, contact_email||null, contact_phone||null,
       opportunity_title, opportunity_type, estimated_value||null,
       expected_close_date||null, initialStage, source||null, notes||null]
    );
    await conn.query(
      'INSERT INTO prospect_stage_history (prospect_id, from_stage, to_stage, changed_by) VALUES (?, ?, ?, ?)',
      [result.insertId, null, initialStage, req.user.id]
    );
    await conn.commit();
    const [rows] = await pool.query('SELECT * FROM prospects WHERE id = ?', [result.insertId]);
    res.status(201).json(rows[0]);
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ error: 'Server error' });
  } finally {
    conn.release();
  }
}

async function update(req, res) {
  const { id } = req.params;
  const { company_name, contact_name, contact_email, contact_phone,
          opportunity_title, opportunity_type, estimated_value,
          expected_close_date, stage, source, notes } = req.body;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [existing] = await conn.query('SELECT stage FROM prospects WHERE id = ?', [id]);
    if (!existing[0]) { await conn.rollback(); return res.status(404).json({ error: 'Not found' }); }
    const prevStage = existing[0].stage;

    await conn.query(
      `UPDATE prospects SET
         company_name       = COALESCE(?, company_name),
         contact_name       = ?,
         contact_email      = ?,
         contact_phone      = ?,
         opportunity_title  = COALESCE(?, opportunity_title),
         opportunity_type   = COALESCE(?, opportunity_type),
         estimated_value    = ?,
         expected_close_date = ?,
         stage              = COALESCE(?, stage),
         source             = ?,
         notes              = ?
       WHERE id = ?`,
      [company_name, contact_name??null, contact_email??null, contact_phone??null,
       opportunity_title, opportunity_type, estimated_value??null,
       expected_close_date??null, stage, source??null, notes??null, id]
    );
    if (stage && stage !== prevStage) {
      await conn.query(
        'INSERT INTO prospect_stage_history (prospect_id, from_stage, to_stage, changed_by) VALUES (?, ?, ?, ?)',
        [id, prevStage, stage, req.user.id]
      );
    }
    await conn.commit();
    const [rows] = await pool.query('SELECT * FROM prospects WHERE id = ?', [id]);
    res.json(rows[0]);
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ error: 'Server error' });
  } finally {
    conn.release();
  }
}

async function convertToClient(req, res) {
  const { id } = req.params;
  const { contract_start, contract_end, contract_value, contract_type, account_manager_id } = req.body;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [pRows] = await conn.query('SELECT * FROM prospects WHERE id = ?', [id]);
    if (!pRows[0]) { await conn.rollback(); return res.status(404).json({ error: 'Prospect not found' }); }
    const p = pRows[0];

    await conn.query(`UPDATE prospects SET stage = 'Won' WHERE id = ?`, [id]);
    if (p.stage !== 'Won') {
      await conn.query(
        'INSERT INTO prospect_stage_history (prospect_id, from_stage, to_stage, changed_by) VALUES (?, ?, ?, ?)',
        [id, p.stage, 'Won', req.user.id]
      );
    }
    const [cResult] = await conn.query(
      `INSERT INTO clients
         (prospect_id, company_name, contact_name, contact_email, contact_phone,
          contract_start, contract_end, contract_value, contract_type, account_manager_id, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, p.company_name, p.contact_name, p.contact_email, p.contact_phone,
       contract_start||null, contract_end||null,
       contract_value||p.estimated_value||null,
       contract_type||null, account_manager_id||null, p.notes||null]
    );
    await conn.commit();
    const [rows] = await pool.query('SELECT * FROM clients WHERE id = ?', [cResult.insertId]);
    res.status(201).json(rows[0]);
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ error: 'Server error' });
  } finally {
    conn.release();
  }
}

module.exports = { list, getOne, create, update, convertToClient, STAGES, OPP_TYPES };
