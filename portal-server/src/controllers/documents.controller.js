const pool = require('../db/pool');
const { projectBilling } = require('./billing.controller');

// ── helpers ──────────────────────────────────────────────────────────────────

function fmt(v) { return v != null ? parseFloat(v) : null; }

// ── PROPOSALS ────────────────────────────────────────────────────────────────

async function listProposals(req, res) {
  const { project_id } = req.params;
  const [rows] = await pool.query(
    `SELECT p.*, u.name AS created_by_name
     FROM proposals p LEFT JOIN users u ON u.id = p.created_by
     WHERE p.project_id = ? ORDER BY p.proposal_date DESC, p.created_at DESC`,
    [project_id]
  );
  res.json(rows.map(r => ({ ...r, amount: fmt(r.amount) })));
}

async function createProposal(req, res) {
  const { project_id } = req.params;
  const { title, proposal_date, amount, currency, status, notes } = req.body;
  if (!title) return res.status(400).json({ error: 'title required' });
  const [r] = await pool.query(
    `INSERT INTO proposals (project_id, title, proposal_date, amount, currency, status, notes, created_by)
     VALUES (?,?,?,?,?,?,?,?)`,
    [project_id, title, proposal_date||null, amount||null, currency||'INR', status||'draft', notes||null, req.user.id]
  );
  const [[row]] = await pool.query('SELECT * FROM proposals WHERE id=?', [r.insertId]);
  res.status(201).json({ ...row, amount: fmt(row.amount) });
}

async function updateProposal(req, res) {
  const { id } = req.params;
  const { title, proposal_date, amount, currency, status, notes } = req.body;
  await pool.query(
    `UPDATE proposals SET title=COALESCE(?,title), proposal_date=?, amount=?, currency=COALESCE(?,currency),
     status=COALESCE(?,status), notes=? WHERE id=?`,
    [title, proposal_date||null, amount||null, currency, status, notes||null, id]
  );
  const [[row]] = await pool.query('SELECT * FROM proposals WHERE id=?', [id]);
  res.json({ ...row, amount: fmt(row.amount) });
}

async function deleteProposal(req, res) {
  await pool.query('DELETE FROM proposals WHERE id=?', [req.params.id]);
  res.json({ ok: true });
}

// ── SOW / CONTRACTS ──────────────────────────────────────────────────────────

async function listSOW(req, res) {
  const { project_id } = req.params;
  const [rows] = await pool.query(
    `SELECT s.*, p.title AS proposal_title, u.name AS created_by_name
     FROM sow_contracts s
     LEFT JOIN proposals p ON p.id = s.proposal_id
     LEFT JOIN users u     ON u.id = s.created_by
     WHERE s.project_id = ? ORDER BY s.contract_date DESC, s.created_at DESC`,
    [project_id]
  );
  res.json(rows.map(r => ({ ...r, contract_value: fmt(r.contract_value) })));
}

async function createSOW(req, res) {
  const { project_id } = req.params;
  const { title, proposal_id, contract_date, contract_value, currency, signed_date, status, notes } = req.body;
  if (!title) return res.status(400).json({ error: 'title required' });
  const [r] = await pool.query(
    `INSERT INTO sow_contracts (project_id, proposal_id, title, contract_date, contract_value, currency, signed_date, status, notes, created_by)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [project_id, proposal_id||null, title, contract_date||null, contract_value||null,
     currency||'INR', signed_date||null, status||'draft', notes||null, req.user.id]
  );
  const [[row]] = await pool.query('SELECT * FROM sow_contracts WHERE id=?', [r.insertId]);
  res.status(201).json({ ...row, contract_value: fmt(row.contract_value) });
}

async function updateSOW(req, res) {
  const { id } = req.params;
  const { title, proposal_id, contract_date, contract_value, currency, signed_date, status, notes } = req.body;
  await pool.query(
    `UPDATE sow_contracts SET title=COALESCE(?,title), proposal_id=?, contract_date=?, contract_value=?,
     currency=COALESCE(?,currency), signed_date=?, status=COALESCE(?,status), notes=? WHERE id=?`,
    [title, proposal_id||null, contract_date||null, contract_value||null, currency,
     signed_date||null, status, notes||null, id]
  );
  const [[row]] = await pool.query('SELECT * FROM sow_contracts WHERE id=?', [id]);
  res.json({ ...row, contract_value: fmt(row.contract_value) });
}

async function deleteSOW(req, res) {
  await pool.query('DELETE FROM sow_contracts WHERE id=?', [req.params.id]);
  res.json({ ok: true });
}

// ── PROJECT SUMMARY ───────────────────────────────────────────────────────────

async function projectDocSummary(req, res) {
  const { project_id } = req.params;
  const [[proj]] = await pool.query(
    `SELECT p.id, p.name, p.tcv, p.stage, c.name AS customer_name
     FROM projects p JOIN customers c ON c.id=p.customer_id WHERE p.id=?`,
    [project_id]
  );
  if (!proj) return res.status(404).json({ error: 'Project not found' });

  const [[{ proposalCount }]] = await pool.query('SELECT COUNT(*) AS proposalCount FROM proposals WHERE project_id=?', [project_id]);
  const [[{ sowCount }]]      = await pool.query('SELECT COUNT(*) AS sowCount FROM sow_contracts WHERE project_id=?', [project_id]);
  // Invoices now live in the Billing module (PO lines → invoices); figures are this project's pre-tax share, INR.
  const { totals } = await projectBilling(project_id);

  res.json({
    project: { ...proj, tcv: fmt(proj.tcv) },
    proposalCount: parseInt(proposalCount),
    sowCount: parseInt(sowCount),
    invoiceCount: totals.invoice_count,
    invoiced: totals.invoiced_inr,
    collected: totals.settled_inr,
    outstanding: Math.round((totals.invoiced_inr - totals.settled_inr) * 100) / 100,
    committed: totals.committed_inr,
    unbilled: totals.unbilled_inr,
  });
}

module.exports = {
  listProposals, createProposal, updateProposal, deleteProposal,
  listSOW, createSOW, updateSOW, deleteSOW,
  projectDocSummary,
};
