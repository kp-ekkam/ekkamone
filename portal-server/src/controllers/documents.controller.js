const pool = require('../db/pool');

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

// ── INVOICES ─────────────────────────────────────────────────────────────────

async function listInvoices(req, res) {
  const { project_id } = req.params;
  const [rows] = await pool.query(
    `SELECT i.*,
       s.title AS sow_title,
       u.name  AS created_by_name,
       COALESCE(SUM(pay.amount), 0) AS paid_amount
     FROM invoices i
     LEFT JOIN sow_contracts s ON s.id = i.sow_id
     LEFT JOIN users u         ON u.id = i.created_by
     LEFT JOIN payments pay    ON pay.invoice_id = i.id
     WHERE i.project_id = ?
     GROUP BY i.id
     ORDER BY i.invoice_date DESC, i.created_at DESC`,
    [project_id]
  );
  res.json(rows.map(r => ({
    ...r, amount: fmt(r.amount), paid_amount: fmt(r.paid_amount),
    outstanding: fmt(r.amount) != null ? fmt(r.amount) - (fmt(r.paid_amount) || 0) : null,
  })));
}

async function createInvoice(req, res) {
  const { project_id } = req.params;
  const { sow_id, invoice_number, invoice_date, due_date, amount, currency, status, notes } = req.body;
  if (!amount) return res.status(400).json({ error: 'amount required' });
  const [r] = await pool.query(
    `INSERT INTO invoices (project_id, sow_id, invoice_number, invoice_date, due_date, amount, currency, status, notes, created_by)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [project_id, sow_id||null, invoice_number||null, invoice_date||null, due_date||null,
     amount, currency||'INR', status||'draft', notes||null, req.user.id]
  );
  const [[row]] = await pool.query('SELECT * FROM invoices WHERE id=?', [r.insertId]);
  res.status(201).json({ ...row, amount: fmt(row.amount), paid_amount: 0, outstanding: fmt(row.amount) });
}

async function updateInvoice(req, res) {
  const { id } = req.params;
  const { sow_id, invoice_number, invoice_date, due_date, amount, currency, status, notes } = req.body;
  await pool.query(
    `UPDATE invoices SET sow_id=?, invoice_number=?, invoice_date=?, due_date=?, amount=COALESCE(?,amount),
     currency=COALESCE(?,currency), status=COALESCE(?,status), notes=? WHERE id=?`,
    [sow_id||null, invoice_number||null, invoice_date||null, due_date||null, amount||null,
     currency, status, notes||null, id]
  );
  const [[row]] = await pool.query(
    `SELECT i.*, COALESCE(SUM(p.amount),0) AS paid_amount FROM invoices i
     LEFT JOIN payments p ON p.invoice_id=i.id WHERE i.id=? GROUP BY i.id`, [id]
  );
  res.json({ ...row, amount: fmt(row.amount), paid_amount: fmt(row.paid_amount) });
}

async function deleteInvoice(req, res) {
  await pool.query('DELETE FROM invoices WHERE id=?', [req.params.id]);
  res.json({ ok: true });
}

// ── PAYMENTS ─────────────────────────────────────────────────────────────────

async function listPayments(req, res) {
  const { project_id } = req.params;
  const [rows] = await pool.query(
    `SELECT pay.*, i.invoice_number, u.name AS created_by_name
     FROM payments pay
     LEFT JOIN invoices i ON i.id = pay.invoice_id
     LEFT JOIN users u    ON u.id = pay.created_by
     WHERE pay.project_id = ? ORDER BY pay.payment_date DESC, pay.created_at DESC`,
    [project_id]
  );
  res.json(rows.map(r => ({ ...r, amount: fmt(r.amount) })));
}

async function createPayment(req, res) {
  const { project_id } = req.params;
  const { invoice_id, payment_date, amount, currency, reference, mode, notes } = req.body;
  if (!invoice_id || !payment_date || !amount) return res.status(400).json({ error: 'invoice_id, payment_date, amount required' });
  const [r] = await pool.query(
    `INSERT INTO payments (invoice_id, project_id, payment_date, amount, currency, reference, mode, notes, created_by)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    [invoice_id, project_id, payment_date, amount, currency||'INR', reference||null, mode||'bank_transfer', notes||null, req.user.id]
  );
  // Auto-update invoice status based on payments
  const [[inv]] = await pool.query(`SELECT amount FROM invoices WHERE id=?`, [invoice_id]);
  const [[{ paid }]] = await pool.query(`SELECT COALESCE(SUM(amount),0) AS paid FROM payments WHERE invoice_id=?`, [invoice_id]);
  const paidAmt = parseFloat(paid);
  const invAmt  = parseFloat(inv.amount);
  const newStatus = paidAmt >= invAmt ? 'paid' : paidAmt > 0 ? 'partially_paid' : 'sent';
  await pool.query('UPDATE invoices SET status=? WHERE id=?', [newStatus, invoice_id]);

  const [[row]] = await pool.query('SELECT * FROM payments WHERE id=?', [r.insertId]);
  res.status(201).json({ ...row, amount: fmt(row.amount) });
}

async function updatePayment(req, res) {
  const { id } = req.params;
  const { payment_date, amount, currency, reference, mode, notes } = req.body;
  await pool.query(
    `UPDATE payments SET payment_date=COALESCE(?,payment_date), amount=COALESCE(?,amount),
     currency=COALESCE(?,currency), reference=?, mode=COALESCE(?,mode), notes=? WHERE id=?`,
    [payment_date, amount||null, currency, reference||null, mode, notes||null, id]
  );
  const [[row]] = await pool.query('SELECT * FROM payments WHERE id=?', [id]);
  res.json({ ...row, amount: fmt(row.amount) });
}

async function deletePayment(req, res) {
  const [[row]] = await pool.query('SELECT invoice_id FROM payments WHERE id=?', [req.params.id]);
  await pool.query('DELETE FROM payments WHERE id=?', [req.params.id]);
  if (row) {
    const [[{ paid }]] = await pool.query(`SELECT COALESCE(SUM(amount),0) AS paid FROM payments WHERE invoice_id=?`, [row.invoice_id]);
    const [[inv]] = await pool.query('SELECT amount FROM invoices WHERE id=?', [row.invoice_id]);
    if (inv) {
      const paidAmt = parseFloat(paid), invAmt = parseFloat(inv.amount);
      const newStatus = paidAmt >= invAmt ? 'paid' : paidAmt > 0 ? 'partially_paid' : 'sent';
      await pool.query('UPDATE invoices SET status=? WHERE id=?', [newStatus, row.invoice_id]);
    }
  }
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
  const [[invSummary]] = await pool.query(
    `SELECT COUNT(*) AS invoiceCount, COALESCE(SUM(amount),0) AS invoiced
     FROM invoices WHERE project_id=?`, [project_id]
  );
  const [[paySummary]] = await pool.query(
    `SELECT COALESCE(SUM(amount),0) AS collected FROM payments WHERE project_id=?`, [project_id]
  );

  res.json({
    project: { ...proj, tcv: fmt(proj.tcv) },
    proposalCount: parseInt(proposalCount),
    sowCount: parseInt(sowCount),
    invoiceCount: parseInt(invSummary.invoiceCount),
    invoiced: fmt(invSummary.invoiced),
    collected: fmt(paySummary.collected),
    outstanding: fmt(invSummary.invoiced) - fmt(paySummary.collected),
  });
}

module.exports = {
  listProposals, createProposal, updateProposal, deleteProposal,
  listSOW, createSOW, updateSOW, deleteSOW,
  listInvoices, createInvoice, updateInvoice, deleteInvoice,
  listPayments, createPayment, updatePayment, deletePayment,
  projectDocSummary,
};
