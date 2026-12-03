/**
 * Billing — customer POs (commitments), invoices raised against them, and payments.
 *
 * Amounts:
 *   - PO lines and invoice allocations are PRE-TAX, in the PO / invoice currency.
 *   - Invoice total = base + GST. Payments settle the total: received + TDS.
 *   - Everything reported in INR uses the stored exchange_rate (PO rate for PO values,
 *     invoice rate for invoice values).
 */
const pool = require('../db/pool');

const CURRENCIES  = ['INR', 'USD', 'AED', 'SGD', 'EUR', 'GBP'];
const COMMITMENTS = ['po', 'sow', 'email', 'contract'];
const LINE_TYPES  = ['services', 'cloud', 'license'];
const FREQUENCIES = ['one_time', 'monthly', 'annual'];
const EPS = 0.5; // rupee/paise tolerance for "fully settled" / "matches"

const n   = v => (v === null || v === undefined || v === '' ? null : Number(v));
const n0  = v => Number(v) || 0;
const r2  = v => Math.round(v * 100) / 100;
// DB DATEs arrive as UTC-midnight Date objects (pool timezone '+00:00') — read them in UTC
const dstr = v => (v ? (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10)) : null);
function toYMD(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function daysBetween(fromYMD, to = new Date()) {
  if (!fromYMD) return null;
  const [y, m, d] = fromYMD.split('-').map(Number);
  const a = Date.UTC(y, m - 1, d);
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.floor((b - a) / 86400000);
}
function addDays(ymd, days) {
  const [y, m, d] = ymd.split('-').map(Number);
  return toYMD(new Date(y, m - 1, d + days));
}
function ageBucket(days) {
  if (days == null || days <= 30) return 'b0_30';
  if (days <= 60) return 'b31_60';
  if (days <= 90) return 'b61_90';
  return 'b90_plus';
}

/** Committed amount for a licence line: qty × unit price × number of billing periods. */
function licenseCommitted(l) {
  const qty = n(l.quantity), price = n(l.unit_price);
  if (qty == null || price == null) return null;
  const term = n(l.term_months);
  const periods = l.billing_frequency === 'monthly' ? (term || 12)
                : l.billing_frequency === 'annual'  ? Math.max(1, Math.ceil((term || 12) / 12))
                : 1;
  return r2(qty * price * periods);
}

// ── shared loaders ──────────────────────────────────────────────────────────

/** PO lines with invoiced (non-cancelled invoices) totals. `where` filters customer_po_lines l / customer_pos po. */
async function loadLines(where = '1=1', params = [], conn = pool) {
  const [rows] = await conn.query(`
    SELECT l.*, po.po_number, po.customer_id, po.currency, po.exchange_rate, po.status AS po_status,
           po.payment_terms_days, p.name AS project_name,
           COALESCE(inv.invoiced, 0) AS invoiced
    FROM customer_po_lines l
    JOIN customer_pos po ON po.id = l.po_id
    LEFT JOIN projects p ON p.id = l.project_id
    LEFT JOIN (
      SELECT il.po_line_id, SUM(il.amount) AS invoiced
      FROM invoice_lines il JOIN invoices i ON i.id = il.invoice_id AND i.is_cancelled = 0
      GROUP BY il.po_line_id
    ) inv ON inv.po_line_id = l.id
    WHERE ${where}
    ORDER BY l.po_id, l.sort_order, l.id`, params);
  return rows.map(shapeLine);
}

function shapeLine(l) {
  const committed = n(l.committed_amount);
  const invoiced  = n0(l.invoiced);
  const rate = n0(l.exchange_rate) || 1;
  return {
    id: l.id, po_id: l.po_id, po_number: l.po_number, customer_id: l.customer_id,
    project_id: l.project_id, project_name: l.project_name,
    line_type: l.line_type, description: l.description,
    committed_amount: committed, open_ended: committed == null,
    product: l.product, quantity: n(l.quantity), unit_price: n(l.unit_price),
    billing_frequency: l.billing_frequency, term_months: n(l.term_months),
    start_date: dstr(l.start_date), end_date: dstr(l.end_date), sort_order: l.sort_order,
    currency: l.currency, exchange_rate: rate, po_status: l.po_status, payment_terms_days: l.payment_terms_days,
    invoiced: r2(invoiced),
    unbilled: committed == null ? null : r2(committed - invoiced),
    over_billed: committed != null && invoiced > committed + EPS,
    committed_inr: committed == null ? null : r2(committed * rate),
    invoiced_inr:  r2(invoiced * rate),
    unbilled_inr:  committed == null ? null : r2(Math.max(0, committed - invoiced) * rate),
  };
}

/** Invoices with settlement figures. */
async function loadInvoices(where = '1=1', params = [], conn = pool) {
  const [rows] = await conn.query(`
    SELECT i.*, c.name AS customer_name,
           COALESCE(pay.received, 0) AS received, COALESCE(pay.tds, 0) AS tds, COALESCE(pay.cnt, 0) AS payment_count,
           pay.last_payment_date, al.po_numbers, al.project_names,
           (SELECT COUNT(*) FROM document_files df WHERE df.entity_type = 'invoice' AND df.entity_id = i.id) AS file_count
    FROM invoices i
    JOIN customers c ON c.id = i.customer_id
    LEFT JOIN (
      SELECT invoice_id, SUM(amount_received) AS received, SUM(tds_amount) AS tds, COUNT(*) AS cnt,
             MAX(payment_date) AS last_payment_date
      FROM payments GROUP BY invoice_id
    ) pay ON pay.invoice_id = i.id
    LEFT JOIN (
      SELECT il.invoice_id,
             GROUP_CONCAT(DISTINCT po.po_number ORDER BY po.po_number SEPARATOR ', ') AS po_numbers,
             GROUP_CONCAT(DISTINCT p.name ORDER BY p.name SEPARATOR ', ')            AS project_names
      FROM invoice_lines il
      JOIN customer_po_lines l ON l.id = il.po_line_id
      JOIN customer_pos po     ON po.id = l.po_id
      LEFT JOIN projects p     ON p.id = l.project_id
      GROUP BY il.invoice_id
    ) al ON al.invoice_id = i.id
    WHERE ${where}
    ORDER BY i.invoice_date DESC, i.id DESC`, params);
  return rows.map(shapeInvoice);
}

function shapeInvoice(i) {
  const total = n0(i.total_amount), received = n0(i.received), tds = n0(i.tds);
  const settled = received + tds;
  const balance = r2(total - settled);
  const rate = n0(i.exchange_rate) || 1;
  const invDate = dstr(i.invoice_date), dueDate = dstr(i.due_date);
  const age = daysBetween(invDate);
  const overdueDays = dueDate ? daysBetween(dueDate) : null;
  const cancelled = !!i.is_cancelled;
  const open = !cancelled && balance > EPS;
  let status;
  if (cancelled) status = 'cancelled';
  else if (!open) status = 'paid';
  else if (overdueDays != null && overdueDays > 0) status = 'overdue';
  else if (settled > EPS) status = 'part_paid';
  else status = 'unpaid';
  return {
    id: i.id, customer_id: i.customer_id, customer_name: i.customer_name,
    invoice_number: i.invoice_number, invoice_date: invDate, due_date: dueDate,
    currency: i.currency, exchange_rate: rate,
    base_amount: n0(i.base_amount), gst_amount: n0(i.gst_amount), total_amount: total,
    received: r2(received), tds: r2(tds), balance: open ? balance : 0,
    is_cancelled: cancelled, notes: i.notes,
    po_numbers: i.po_numbers || '', project_names: i.project_names || '',
    payment_count: Number(i.payment_count) || 0, file_count: Number(i.file_count) || 0,
    last_payment_date: dstr(i.last_payment_date),
    status, part_paid: open && settled > EPS,
    age_days: open ? age : null,
    overdue_days: open && overdueDays != null && overdueDays > 0 ? overdueDays : 0,
    total_inr: r2(total * rate), balance_inr: open ? r2(balance * rate) : 0,
  };
}

// ── POs ─────────────────────────────────────────────────────────────────────

function summarisePO(po, lines) {
  const rate = n0(po.exchange_rate) || 1;
  const fixed = lines.filter(l => !l.open_ended);
  const value    = r2(fixed.reduce((s, l) => s + l.committed_amount, 0));
  const invoiced = r2(lines.reduce((s, l) => s + l.invoiced, 0));
  const unbilled = r2(fixed.reduce((s, l) => s + Math.max(0, l.unbilled), 0));
  return {
    id: po.id, customer_id: po.customer_id, customer_name: po.customer_name,
    po_number: po.po_number, commitment_type: po.commitment_type,
    po_date: dstr(po.po_date), valid_from: dstr(po.valid_from), valid_to: dstr(po.valid_to),
    currency: po.currency, exchange_rate: rate, payment_terms_days: po.payment_terms_days,
    status: po.status, notes: po.notes, file_count: Number(po.file_count) || 0,
    value, invoiced, unbilled,
    has_open_ended: lines.some(l => l.open_ended),
    over_billed: lines.some(l => l.over_billed),
    value_inr: r2(value * rate), invoiced_inr: r2(invoiced * rate), unbilled_inr: r2(unbilled * rate),
    expired: po.status === 'active' && po.valid_to && daysBetween(dstr(po.valid_to)) > 0,
    lines,
  };
}

async function loadPOs(where = '1=1', params = []) {
  const [pos] = await pool.query(`
    SELECT po.*, c.name AS customer_name,
           (SELECT COUNT(*) FROM document_files df WHERE df.entity_type = 'po' AND df.entity_id = po.id) AS file_count
    FROM customer_pos po JOIN customers c ON c.id = po.customer_id
    WHERE ${where}
    ORDER BY po.po_date DESC, po.id DESC`, params);
  if (!pos.length) return [];
  const lines = await loadLines('l.po_id IN (?)', [pos.map(p => p.id)]);
  const byPo = new Map();
  for (const l of lines) (byPo.get(l.po_id) || byPo.set(l.po_id, []).get(l.po_id)).push(l);
  return pos.map(po => summarisePO(po, byPo.get(po.id) || []));
}

async function listPOs(req, res) {
  try {
    const conds = [], params = [];
    if (req.query.customer_id) { conds.push('po.customer_id = ?'); params.push(req.query.customer_id); }
    if (req.query.status)      { conds.push('po.status = ?');      params.push(req.query.status); }
    res.json(await loadPOs(conds.join(' AND ') || '1=1', params));
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

async function getPO(req, res) {
  try {
    const [po] = await loadPOs('po.id = ?', [req.params.id]);
    if (!po) return res.status(404).json({ error: 'PO not found' });
    const lineIds = po.lines.map(l => l.id);
    let invoices = [];
    if (lineIds.length) {
      invoices = await loadInvoices('i.id IN (SELECT invoice_id FROM invoice_lines WHERE po_line_id IN (?))', [lineIds]);
      const [allocs] = await pool.query('SELECT invoice_id, po_line_id, amount FROM invoice_lines WHERE po_line_id IN (?)', [lineIds]);
      for (const inv of invoices) {
        inv.allocations = allocs.filter(a => a.invoice_id === inv.id).map(a => ({ po_line_id: a.po_line_id, amount: n0(a.amount) }));
      }
    }
    res.json({ ...po, invoices });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

function validatePOBody(b) {
  if (!b.customer_id) return 'Customer is required';
  if (!b.po_number || !String(b.po_number).trim()) return 'PO / reference number is required';
  if (b.commitment_type && !COMMITMENTS.includes(b.commitment_type)) return 'Invalid commitment type';
  if (b.currency && !CURRENCIES.includes(b.currency)) return 'Invalid currency';
  if ((b.currency || 'INR') !== 'INR' && !(n(b.exchange_rate) > 0)) return 'Exchange rate to INR is required for a foreign-currency PO';
  if (!Array.isArray(b.lines) || !b.lines.length) return 'Add at least one line';
  for (const [i, l] of b.lines.entries()) {
    if (!l.project_id) return `Line ${i + 1}: project is required`;
    if (!LINE_TYPES.includes(l.line_type)) return `Line ${i + 1}: invalid type`;
    if (l.billing_frequency && !FREQUENCIES.includes(l.billing_frequency)) return `Line ${i + 1}: invalid billing frequency`;
    const amt = lineCommitted(l);
    if (l.line_type !== 'cloud' && amt == null) return `Line ${i + 1}: committed value is required (only Cloud lines can be open-ended)`;
    if (amt != null && amt < 0) return `Line ${i + 1}: committed value can't be negative`;
  }
  return null;
}

function lineCommitted(l) {
  const explicit = n(l.committed_amount);
  if (explicit != null) return explicit;
  return l.line_type === 'license' ? licenseCommitted(l) : null;
}

function lineParams(l, idx) {
  const isLic = l.line_type === 'license';
  return [
    l.project_id, l.line_type, l.description || null, lineCommitted(l),
    isLic ? (l.product || null) : null,
    isLic ? n(l.quantity) : null,
    isLic ? n(l.unit_price) : null,
    isLic ? (l.billing_frequency || null) : null,
    isLic ? n(l.term_months) : null,
    l.start_date || null, l.end_date || null, idx,
  ];
}

async function savePO(req, res) {
  const b = req.body;
  const err = validatePOBody(b);
  if (err) return res.status(400).json({ error: err });
  const id = req.params.id ? Number(req.params.id) : null;
  const currency = b.currency || 'INR';
  const rate = currency === 'INR' ? 1 : n(b.exchange_rate);
  const header = [
    b.customer_id, String(b.po_number).trim(), b.commitment_type || 'po',
    b.po_date || null, b.valid_from || null, b.valid_to || null,
    currency, rate, Number.isFinite(n(b.payment_terms_days)) ? n(b.payment_terms_days) : 30,
    b.status || 'active', b.notes || null,
  ];

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    let poId = id;
    if (id) {
      const [[cur]] = await conn.query('SELECT * FROM customer_pos WHERE id = ? FOR UPDATE', [id]);
      if (!cur) { await conn.rollback(); return res.status(404).json({ error: 'PO not found' }); }
      const [[{ invCount }]] = await conn.query(`
        SELECT COUNT(*) AS invCount FROM invoice_lines il JOIN customer_po_lines l ON l.id = il.po_line_id WHERE l.po_id = ?`, [id]);
      if (invCount > 0 && (cur.currency !== currency || Number(cur.customer_id) !== Number(b.customer_id))) {
        await conn.rollback();
        return res.status(409).json({ error: 'This PO already has invoices — its customer and currency can no longer be changed.' });
      }
      await conn.query(`
        UPDATE customer_pos SET customer_id=?, po_number=?, commitment_type=?, po_date=?, valid_from=?, valid_to=?,
               currency=?, exchange_rate=?, payment_terms_days=?, status=?, notes=? WHERE id=?`, [...header, id]);

      // Lines: update kept, insert new, delete removed (only if never invoiced)
      const [existing] = await conn.query('SELECT id FROM customer_po_lines WHERE po_id = ?', [id]);
      const keep = new Set(b.lines.filter(l => l.id).map(l => Number(l.id)));
      const removed = existing.map(r => r.id).filter(lid => !keep.has(lid));
      if (removed.length) {
        const [[{ used }]] = await conn.query('SELECT COUNT(*) AS used FROM invoice_lines WHERE po_line_id IN (?)', [removed]);
        if (used > 0) {
          await conn.rollback();
          return res.status(409).json({ error: 'A line you removed already has invoices against it — it can\'t be deleted.' });
        }
        await conn.query('DELETE FROM customer_po_lines WHERE id IN (?)', [removed]);
      }
      const validIds = new Set(existing.map(r => r.id));
      for (const [idx, l] of b.lines.entries()) {
        if (l.id && validIds.has(Number(l.id))) {
          await conn.query(`
            UPDATE customer_po_lines SET project_id=?, line_type=?, description=?, committed_amount=?, product=?, quantity=?,
                   unit_price=?, billing_frequency=?, term_months=?, start_date=?, end_date=?, sort_order=? WHERE id=? AND po_id=?`,
            [...lineParams(l, idx), l.id, id]);
        } else {
          await conn.query(`
            INSERT INTO customer_po_lines (project_id, line_type, description, committed_amount, product, quantity,
                   unit_price, billing_frequency, term_months, start_date, end_date, sort_order, po_id)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, [...lineParams(l, idx), id]);
        }
      }
    } else {
      const [r] = await conn.query(`
        INSERT INTO customer_pos (customer_id, po_number, commitment_type, po_date, valid_from, valid_to,
               currency, exchange_rate, payment_terms_days, status, notes, created_by)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [...header, req.user?.id || null]);
      poId = r.insertId;
      for (const [idx, l] of b.lines.entries()) {
        await conn.query(`
          INSERT INTO customer_po_lines (project_id, line_type, description, committed_amount, product, quantity,
                 unit_price, billing_frequency, term_months, start_date, end_date, sort_order, po_id)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, [...lineParams(l, idx), poId]);
      }
    }
    await conn.commit();
    const [po] = await loadPOs('po.id = ?', [poId]);
    res.status(id ? 200 : 201).json(po);
  } catch (e) {
    await conn.rollback().catch(() => {});
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  } finally { conn.release(); }
}

async function deletePO(req, res) {
  try {
    const [[{ used }]] = await pool.query(`
      SELECT COUNT(*) AS used FROM invoice_lines il JOIN customer_po_lines l ON l.id = il.po_line_id WHERE l.po_id = ?`, [req.params.id]);
    if (used > 0) return res.status(409).json({ error: 'This PO has invoices against it. Delete or re-tag those invoices first, or mark the PO Closed / Cancelled.' });
    await pool.query('DELETE FROM document_files WHERE entity_type = ? AND entity_id = ?', ['po', req.params.id]);
    const [r] = await pool.query('DELETE FROM customer_pos WHERE id = ?', [req.params.id]);
    if (!r.affectedRows) return res.status(404).json({ error: 'PO not found' });
    res.json({ ok: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

/** Lines a new/edited invoice for this customer can be tagged to. */
async function openLines(req, res) {
  if (!req.query.customer_id) return res.status(400).json({ error: 'customer_id required' });
  try {
    res.json(await loadLines("po.customer_id = ? AND po.status <> 'cancelled'", [req.query.customer_id]));
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

// ── Invoices ────────────────────────────────────────────────────────────────

async function listInvoices(req, res) {
  try {
    const conds = [], params = [];
    if (req.query.customer_id) { conds.push('i.customer_id = ?'); params.push(req.query.customer_id); }
    let rows = await loadInvoices(conds.join(' AND ') || '1=1', params);
    const s = req.query.status;
    if (s === 'open')         rows = rows.filter(r => r.balance > 0);
    else if (s === 'overdue') rows = rows.filter(r => r.status === 'overdue');
    else if (s)               rows = rows.filter(r => r.status === s);
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

async function getInvoice(req, res) {
  try {
    const [inv] = await loadInvoices('i.id = ?', [req.params.id]);
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });
    const [allocs] = await pool.query(`
      SELECT il.po_line_id, il.amount, l.description, l.line_type, po.po_number, p.name AS project_name
      FROM invoice_lines il
      JOIN customer_po_lines l ON l.id = il.po_line_id
      JOIN customer_pos po ON po.id = l.po_id
      LEFT JOIN projects p ON p.id = l.project_id
      WHERE il.invoice_id = ? ORDER BY il.id`, [inv.id]);
    const [payments] = await pool.query('SELECT * FROM payments WHERE invoice_id = ? ORDER BY payment_date, id', [inv.id]);
    res.json({
      ...inv,
      allocations: allocs.map(a => ({ ...a, amount: n0(a.amount) })),
      payments: payments.map(p => ({ ...p, payment_date: dstr(p.payment_date), amount_received: n0(p.amount_received), tds_amount: n0(p.tds_amount) })),
    });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

async function saveInvoice(req, res) {
  const b = req.body;
  const id = req.params.id ? Number(req.params.id) : null;
  if (!b.customer_id) return res.status(400).json({ error: 'Customer is required' });
  if (!b.invoice_number || !String(b.invoice_number).trim()) return res.status(400).json({ error: 'Invoice number is required' });
  if (!b.invoice_date) return res.status(400).json({ error: 'Invoice date is required' });
  const allocations = (b.allocations || [])
    .map(a => ({ po_line_id: Number(a.po_line_id), amount: n(a.amount) }))
    .filter(a => a.po_line_id && a.amount);
  if (!allocations.length) return res.status(400).json({ error: 'Tag the invoice to at least one PO line with an amount' });
  if (allocations.some(a => a.amount < 0)) return res.status(400).json({ error: 'Allocated amounts can\'t be negative' });
  if (new Set(allocations.map(a => a.po_line_id)).size !== allocations.length) return res.status(400).json({ error: 'Each PO line can appear only once on an invoice' });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const lines = await loadLines('l.id IN (?)', [allocations.map(a => a.po_line_id)], conn);
    if (lines.length !== allocations.length) { await conn.rollback(); return res.status(400).json({ error: 'Unknown PO line' }); }
    if (lines.some(l => Number(l.customer_id) !== Number(b.customer_id))) {
      await conn.rollback(); return res.status(400).json({ error: 'All PO lines must belong to the invoice\'s customer' });
    }
    const currencies = new Set(lines.map(l => l.currency));
    if (currencies.size > 1) { await conn.rollback(); return res.status(400).json({ error: 'An invoice can only cover PO lines in one currency' }); }
    const currency = [...currencies][0];
    const rate = currency === 'INR' ? 1 : n(b.exchange_rate);
    if (!(rate > 0)) { await conn.rollback(); return res.status(400).json({ error: `Exchange rate ${currency} → INR is required` }); }

    // Over-billing check (line invoiced excluding this invoice + new amount > committed)
    let prior = new Map();
    if (id) {
      const [mine] = await conn.query('SELECT po_line_id, amount FROM invoice_lines WHERE invoice_id = ?', [id]);
      prior = new Map(mine.map(m => [m.po_line_id, n0(m.amount)]));
    }
    if (!b.is_cancelled && !b.allow_overbill) {
      const over = [];
      for (const a of allocations) {
        const l = lines.find(x => x.id === a.po_line_id);
        if (l.open_ended) continue;
        const after = l.invoiced - (prior.get(l.id) || 0) + a.amount;
        if (after > l.committed_amount + EPS) {
          over.push(`${l.po_number} · ${l.description || l.project_name || 'line'}: ${currency} ${r2(after - l.committed_amount).toLocaleString('en-IN')} over the committed ${l.committed_amount.toLocaleString('en-IN')}`);
        }
      }
      if (over.length) { await conn.rollback(); return res.status(409).json({ error: 'over_billed', details: over }); }
    }

    const base = r2(allocations.reduce((s, a) => s + a.amount, 0));
    const gst = r2(n0(b.gst_amount));
    const total = r2(base + gst);
    const terms = Math.max(...lines.map(l => Number(l.payment_terms_days) || 0));
    const dueDate = b.due_date || addDays(b.invoice_date, terms || 30);

    // Duplicate invoice number for the same customer
    const [[dup]] = await conn.query(
      'SELECT id FROM invoices WHERE customer_id = ? AND invoice_number = ? AND id <> ? LIMIT 1',
      [b.customer_id, String(b.invoice_number).trim(), id || 0]);
    if (dup) { await conn.rollback(); return res.status(409).json({ error: `Invoice ${b.invoice_number} already exists for this customer` }); }

    const vals = [b.customer_id, String(b.invoice_number).trim(), b.invoice_date, dueDate, currency, rate, base, gst, total, b.is_cancelled ? 1 : 0, b.notes || null];
    let invId = id;
    if (id) {
      const [[cur]] = await conn.query(`
        SELECT i.id, COALESCE(SUM(p.amount_received + p.tds_amount), 0) AS settled
        FROM invoices i LEFT JOIN payments p ON p.invoice_id = i.id WHERE i.id = ? GROUP BY i.id`, [id]);
      if (!cur) { await conn.rollback(); return res.status(404).json({ error: 'Invoice not found' }); }
      if (n0(cur.settled) > total + EPS) {
        await conn.rollback();
        return res.status(409).json({ error: `Payments already recorded (${n0(cur.settled).toLocaleString('en-IN')}) exceed the new invoice total` });
      }
      await conn.query(`
        UPDATE invoices SET customer_id=?, invoice_number=?, invoice_date=?, due_date=?, currency=?, exchange_rate=?,
               base_amount=?, gst_amount=?, total_amount=?, is_cancelled=?, notes=? WHERE id=?`, [...vals, id]);
      await conn.query('DELETE FROM invoice_lines WHERE invoice_id = ?', [id]);
    } else {
      const [r] = await conn.query(`
        INSERT INTO invoices (customer_id, invoice_number, invoice_date, due_date, currency, exchange_rate,
               base_amount, gst_amount, total_amount, is_cancelled, notes, created_by)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [...vals, req.user?.id || null]);
      invId = r.insertId;
    }
    for (const a of allocations) {
      await conn.query('INSERT INTO invoice_lines (invoice_id, po_line_id, amount) VALUES (?,?,?)', [invId, a.po_line_id, a.amount]);
    }
    await conn.commit();
    const [inv] = await loadInvoices('i.id = ?', [invId]);
    res.status(id ? 200 : 201).json(inv);
  } catch (e) {
    await conn.rollback().catch(() => {});
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  } finally { conn.release(); }
}

async function deleteInvoice(req, res) {
  try {
    const [[{ cnt }]] = await pool.query('SELECT COUNT(*) AS cnt FROM payments WHERE invoice_id = ?', [req.params.id]);
    if (cnt > 0) return res.status(409).json({ error: 'This invoice has payments recorded. Delete the payments first, or mark the invoice Cancelled.' });
    await pool.query('DELETE FROM document_files WHERE entity_type = ? AND entity_id = ?', ['invoice', req.params.id]);
    const [r] = await pool.query('DELETE FROM invoices WHERE id = ?', [req.params.id]);
    if (!r.affectedRows) return res.status(404).json({ error: 'Invoice not found' });
    res.json({ ok: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

// ── Payments ────────────────────────────────────────────────────────────────

async function savePayment(req, res) {
  const b = req.body;
  const paymentId = req.params.paymentId ? Number(req.params.paymentId) : null;
  const received = r2(n0(b.amount_received)), tds = r2(n0(b.tds_amount));
  if (!b.payment_date) return res.status(400).json({ error: 'Payment date is required' });
  if (received < 0 || tds < 0) return res.status(400).json({ error: 'Amounts can\'t be negative' });
  if (received + tds <= 0) return res.status(400).json({ error: 'Enter the amount received and/or TDS' });
  try {
    let invoiceId = req.params.id ? Number(req.params.id) : null;
    if (paymentId) {
      const [[p]] = await pool.query('SELECT invoice_id FROM payments WHERE id = ?', [paymentId]);
      if (!p) return res.status(404).json({ error: 'Payment not found' });
      invoiceId = p.invoice_id;
    }
    const [inv] = await loadInvoices('i.id = ?', [invoiceId]);
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });
    if (inv.is_cancelled) return res.status(409).json({ error: 'This invoice is cancelled' });
    let settledOthers = inv.received + inv.tds;
    if (paymentId) {
      const [[p]] = await pool.query('SELECT amount_received, tds_amount FROM payments WHERE id = ?', [paymentId]);
      settledOthers -= n0(p.amount_received) + n0(p.tds_amount);
    }
    if (settledOthers + received + tds > inv.total_amount + EPS) {
      return res.status(409).json({ error: `That's more than the invoice balance of ${inv.currency} ${r2(inv.total_amount - settledOthers).toLocaleString('en-IN')}` });
    }
    const vals = [b.payment_date, received, tds, b.mode || null, b.reference || null, b.notes || null];
    if (paymentId) {
      await pool.query('UPDATE payments SET payment_date=?, amount_received=?, tds_amount=?, mode=?, reference=?, notes=? WHERE id=?', [...vals, paymentId]);
    } else {
      await pool.query(`INSERT INTO payments (payment_date, amount_received, tds_amount, mode, reference, notes, invoice_id, created_by)
                        VALUES (?,?,?,?,?,?,?,?)`, [...vals, invoiceId, req.user?.id || null]);
    }
    const [updated] = await loadInvoices('i.id = ?', [invoiceId]);
    res.status(paymentId ? 200 : 201).json(updated);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

async function deletePayment(req, res) {
  try {
    const [r] = await pool.query('DELETE FROM payments WHERE id = ?', [req.params.paymentId]);
    if (!r.affectedRows) return res.status(404).json({ error: 'Payment not found' });
    res.json({ ok: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

// ── Summary ─────────────────────────────────────────────────────────────────

async function summary(req, res) {
  try {
    const pos = await loadPOs("po.status <> 'cancelled'");
    const invoices = (await loadInvoices()).filter(i => !i.is_cancelled);
    const activePOs = pos.filter(p => p.status === 'active');

    const tiles = {
      po_count: activePOs.length,
      po_value_inr:    r2(activePOs.reduce((s, p) => s + p.value_inr, 0)),
      invoiced_inr:    r2(activePOs.reduce((s, p) => s + p.invoiced_inr, 0)),
      po_outstanding_inr: r2(activePOs.reduce((s, p) => s + p.unbilled_inr, 0)),
      open_ended_lines: activePOs.reduce((s, p) => s + p.lines.filter(l => l.open_ended).length, 0),
      receivable_inr:  r2(invoices.reduce((s, i) => s + i.balance_inr, 0)),
      overdue_inr:     r2(invoices.filter(i => i.status === 'overdue').reduce((s, i) => s + i.balance_inr, 0)),
      open_invoices:   invoices.filter(i => i.balance > 0).length,
      overdue_invoices: invoices.filter(i => i.status === 'overdue').length,
      over_billed_pos: pos.filter(p => p.over_billed).length,
      expired_pos:     activePOs.filter(p => p.expired).length,
    };

    // Ageing by customer (open balances, INR, by invoice age)
    const byCust = new Map();
    const row = (id, name) => byCust.get(id) || byCust.set(id, {
      customer_id: id, customer_name: name, b0_30: 0, b31_60: 0, b61_90: 0, b90_plus: 0, total: 0, overdue: 0, po_outstanding: 0,
    }).get(id);
    for (const i of invoices) {
      if (!(i.balance > 0)) continue;
      const r = row(i.customer_id, i.customer_name);
      r[ageBucket(i.age_days)] += i.balance_inr;
      r.total += i.balance_inr;
      if (i.status === 'overdue') r.overdue += i.balance_inr;
    }
    for (const p of activePOs) {
      if (p.unbilled_inr > 0) row(p.customer_id, p.customer_name).po_outstanding += p.unbilled_inr;
    }
    const ageing = [...byCust.values()]
      .map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'number' && k !== 'customer_id' ? r2(v) : v])))
      .sort((a, b) => b.total - a.total || b.po_outstanding - a.po_outstanding);

    res.json({ tiles, ageing });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

// ── Per project (Docs panel) ────────────────────────────────────────────────

async function projectBilling(projectId) {
  const lines = await loadLines('l.project_id = ?', [projectId]);
  const lineIds = lines.map(l => l.id);
  let invoices = [];
  if (lineIds.length) {
    invoices = await loadInvoices('i.id IN (SELECT invoice_id FROM invoice_lines WHERE po_line_id IN (?))', [lineIds]);
    const [allocs] = await pool.query(
      'SELECT invoice_id, SUM(amount) AS amount FROM invoice_lines WHERE po_line_id IN (?) GROUP BY invoice_id', [lineIds]);
    const allocMap = new Map(allocs.map(a => [a.invoice_id, n0(a.amount)]));
    for (const inv of invoices) {
      // This project's pre-tax share of the invoice, and its proportional share of what's been settled
      const share = allocMap.get(inv.id) || 0;
      const ratio = inv.base_amount ? share / inv.base_amount : 0;
      inv.project_amount = r2(share);
      inv.project_amount_inr = r2(share * inv.exchange_rate);
      inv.project_settled_inr = r2((inv.received + inv.tds) * ratio * inv.exchange_rate * (inv.base_amount / (inv.total_amount || 1)));
    }
  }
  const live = invoices.filter(i => !i.is_cancelled);
  return {
    lines, invoices,
    totals: {
      committed_inr: r2(lines.filter(l => !l.open_ended && l.po_status !== 'cancelled').reduce((s, l) => s + l.committed_inr, 0)),
      invoiced_inr:  r2(live.reduce((s, i) => s + i.project_amount_inr, 0)),
      settled_inr:   r2(live.reduce((s, i) => s + i.project_settled_inr, 0)),
      unbilled_inr:  r2(lines.filter(l => l.po_status === 'active').reduce((s, l) => s + (l.unbilled_inr || 0), 0)),
      invoice_count: live.length,
    },
  };
}

async function projectBillingHandler(req, res) {
  try { res.json(await projectBilling(req.params.projectId)); }
  catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

// ── Reports ─────────────────────────────────────────────────────────────────

const ymdDiff = (a, b) => {
  if (!a || !b) return null;
  const [y1, m1, d1] = a.split('-').map(Number), [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
};
const roundAll = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' && !k.endsWith('_id') && !k.endsWith('count') ? r2(v) : v]));

/**
 * Collections against invoices.
 * Invoices are picked by invoice date (from / to); "collected in period" is cash by payment date.
 */
async function collectionsReport(req, res) {
  try {
    const { from, to, customer_id } = req.query;
    const conds = ['i.is_cancelled = 0'], params = [];
    if (from)        { conds.push('i.invoice_date >= ?'); params.push(from); }
    if (to)          { conds.push('i.invoice_date <= ?'); params.push(to); }
    if (customer_id) { conds.push('i.customer_id = ?');   params.push(customer_id); }
    const invoices = (await loadInvoices(conds.join(' AND '), params)).map(i => {
      const settled = i.received + i.tds;
      return {
        ...i,
        settled: r2(settled),
        collected_pct: i.total_amount ? r2(Math.min(100, settled / i.total_amount * 100)) : 0,
        days_to_collect: i.status === 'paid' ? ymdDiff(i.invoice_date, i.last_payment_date) : null,
        received_inr: r2(i.received * i.exchange_rate),
        tds_inr: r2(i.tds * i.exchange_rate),
      };
    });

    const byCust = new Map();
    for (const i of invoices) {
      const r = byCust.get(i.customer_id) || byCust.set(i.customer_id, {
        customer_id: i.customer_id, customer_name: i.customer_name, invoice_count: 0, paid_count: 0,
        invoiced_inr: 0, received_inr: 0, tds_inr: 0, balance_inr: 0, overdue_inr: 0, _days: 0,
      }).get(i.customer_id);
      r.invoice_count++;
      r.invoiced_inr += i.total_inr;
      r.received_inr += i.received_inr;
      r.tds_inr      += i.tds_inr;
      r.balance_inr  += i.balance_inr;
      if (i.status === 'overdue') r.overdue_inr += i.balance_inr;
      if (i.days_to_collect != null) { r.paid_count++; r._days += i.days_to_collect; }
    }
    const byCustomer = [...byCust.values()].map(({ _days, ...r }) => roundAll({
      ...r,
      collected_pct: r.invoiced_inr ? Math.min(100, (r.received_inr + r.tds_inr) / r.invoiced_inr * 100) : 0,
      avg_days_to_collect: r.paid_count ? Math.round(_days / r.paid_count) : null,
    })).sort((a, b) => b.invoiced_inr - a.invoiced_inr);

    // Cash received in the period, by payment date (whatever the invoice date)
    const pconds = ['i.is_cancelled = 0'], pparams = [];
    if (from)        { pconds.push('p.payment_date >= ?'); pparams.push(from); }
    if (to)          { pconds.push('p.payment_date <= ?'); pparams.push(to); }
    if (customer_id) { pconds.push('i.customer_id = ?');   pparams.push(customer_id); }
    const [pays] = await pool.query(`
      SELECT p.id, p.invoice_id, p.payment_date, p.amount_received, p.tds_amount, p.mode, p.reference,
             i.invoice_number, i.invoice_date, i.currency, i.exchange_rate, i.customer_id, c.name AS customer_name
      FROM payments p
      JOIN invoices i  ON i.id = p.invoice_id
      JOIN customers c ON c.id = i.customer_id
      WHERE ${pconds.join(' AND ')}
      ORDER BY p.payment_date DESC, p.id DESC`, pparams);
    const payments = pays.map(p => {
      const rate = n0(p.exchange_rate) || 1;
      return {
        id: p.id, invoice_id: p.invoice_id, invoice_number: p.invoice_number, invoice_date: dstr(p.invoice_date),
        customer_id: p.customer_id, customer_name: p.customer_name, currency: p.currency,
        payment_date: dstr(p.payment_date), amount_received: n0(p.amount_received), tds_amount: n0(p.tds_amount),
        mode: p.mode, reference: p.reference,
        received_inr: r2(n0(p.amount_received) * rate), tds_inr: r2(n0(p.tds_amount) * rate),
        days_from_invoice: ymdDiff(dstr(p.invoice_date), dstr(p.payment_date)),
      };
    });

    const sum = (arr, k) => r2(arr.reduce((s, x) => s + (x[k] || 0), 0));
    const paid = invoices.filter(i => i.days_to_collect != null);
    const totals = {
      invoice_count: invoices.length,
      invoiced_inr: sum(invoices, 'total_inr'),
      received_inr: sum(invoices, 'received_inr'),
      tds_inr:      sum(invoices, 'tds_inr'),
      balance_inr:  sum(invoices, 'balance_inr'),
      overdue_inr:  r2(invoices.filter(i => i.status === 'overdue').reduce((s, i) => s + i.balance_inr, 0)),
      avg_days_to_collect: paid.length ? Math.round(paid.reduce((s, i) => s + i.days_to_collect, 0) / paid.length) : null,
      cash_in_period_inr: sum(payments, 'received_inr'),
      tds_in_period_inr:  sum(payments, 'tds_inr'),
    };
    totals.collected_pct = totals.invoiced_inr ? r2(Math.min(100, (totals.received_inr + totals.tds_inr) / totals.invoiced_inr * 100)) : 0;

    res.json({ totals, byCustomer, invoices, payments });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

/**
 * PO value balance: per PO and per line — committed, invoiced, still to bill, and how much of
 * what was invoiced has been collected. All pre-tax (an invoice's settlement is applied to its
 * lines in proportion), so the numbers add up against the PO value.
 */
async function poBalanceReport(req, res) {
  try {
    const { customer_id, status = 'active' } = req.query;
    const conds = [], params = [];
    if (status !== 'all') { conds.push('po.status = ?'); params.push(status); }
    if (customer_id)      { conds.push('po.customer_id = ?'); params.push(customer_id); }
    const pos = await loadPOs(conds.join(' AND ') || '1=1', params);
    const lineIds = pos.flatMap(p => p.lines.map(l => l.id));

    const collectedByLine = new Map();
    if (lineIds.length) {
      const [allocs] = await pool.query(`
        SELECT il.po_line_id, il.amount, i.total_amount, COALESCE(pay.settled, 0) AS settled
        FROM invoice_lines il
        JOIN invoices i ON i.id = il.invoice_id AND i.is_cancelled = 0
        LEFT JOIN (SELECT invoice_id, SUM(amount_received + tds_amount) AS settled FROM payments GROUP BY invoice_id) pay
               ON pay.invoice_id = i.id
        WHERE il.po_line_id IN (?)`, [lineIds]);
      for (const a of allocs) {
        const ratio = n0(a.total_amount) ? Math.min(1, n0(a.settled) / n0(a.total_amount)) : 0;
        collectedByLine.set(a.po_line_id, (collectedByLine.get(a.po_line_id) || 0) + n0(a.amount) * ratio);
      }
    }

    const rows = pos.map(po => {
      const lines = po.lines.map(l => {
        const collected = r2(collectedByLine.get(l.id) || 0);
        return {
          ...l, collected, receivable: r2(l.invoiced - collected),
          collected_inr: r2(collected * l.exchange_rate), receivable_inr: r2((l.invoiced - collected) * l.exchange_rate),
          billed_pct: l.committed_amount ? r2(l.invoiced / l.committed_amount * 100) : null,
        };
      });
      const collected = r2(lines.reduce((s, l) => s + l.collected, 0));
      return {
        ...po, lines, collected, receivable: r2(po.invoiced - collected),
        collected_inr: r2(collected * po.exchange_rate), receivable_inr: r2((po.invoiced - collected) * po.exchange_rate),
        billed_pct: po.value ? r2(po.invoiced / po.value * 100) : null,
        collected_pct: po.invoiced ? r2(collected / po.invoiced * 100) : null,
      };
    });

    const byCust = new Map();
    for (const p of rows) {
      const r = byCust.get(p.customer_id) || byCust.set(p.customer_id, {
        customer_id: p.customer_id, customer_name: p.customer_name, po_count: 0,
        value_inr: 0, invoiced_inr: 0, unbilled_inr: 0, collected_inr: 0, receivable_inr: 0,
      }).get(p.customer_id);
      r.po_count++;
      r.value_inr += p.value_inr; r.invoiced_inr += p.invoiced_inr; r.unbilled_inr += p.unbilled_inr;
      r.collected_inr += p.collected_inr; r.receivable_inr += p.receivable_inr;
    }
    const byCustomer = [...byCust.values()].map(roundAll).sort((a, b) => b.unbilled_inr - a.unbilled_inr);
    const totals = ['value_inr', 'invoiced_inr', 'unbilled_inr', 'collected_inr', 'receivable_inr']
      .reduce((t, k) => ({ ...t, [k]: r2(rows.reduce((s, p) => s + p[k], 0)) }), { po_count: rows.length });

    res.json({ totals, byCustomer, pos: rows });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

module.exports = {
  listPOs, getPO, savePO, deletePO, openLines,
  listInvoices, getInvoice, saveInvoice, deleteInvoice,
  savePayment, deletePayment,
  summary, projectBillingHandler, projectBilling,
  collectionsReport, poBalanceReport,
  licenseCommitted,
};
