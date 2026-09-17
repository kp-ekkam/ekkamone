const pool = require('../db/pool');

// Full expense grid for a FY
// Returns: { employees: [...], opex: [...], capex: [...] }
async function grid(req, res) {
  const { fy_year } = req.query;
  if (!fy_year) return res.status(400).json({ error: 'fy_year required' });
  const fy = parseInt(fy_year);

  // Calendar year for a given FY month
  function calYear(month) { return month >= 4 ? fy : fy + 1; }
  // First day of a month (Date)
  function monthStart(month) { return new Date(calYear(month), month - 1, 1); }
  // Last day of a month (Date)
  function monthEnd(month) { return new Date(calYear(month), month, 0); }

  const FY_MONTHS = [4,5,6,7,8,9,10,11,12,1,2,3];

  try {
    const [employees] = await pool.query('SELECT * FROM employees ORDER BY sort_order, name');
    const [salaries] = await pool.query(`
      SELECT employee_id, month, amount
      FROM employee_salary_entries
      WHERE (fy_year = ? AND month BETWEEN 4 AND 12)
         OR (fy_year = ? AND month BETWEEN 1 AND 3)
    `, [fy, fy + 1]);

    const salaryMap = {};
    for (const s of salaries) {
      if (!salaryMap[s.employee_id]) salaryMap[s.employee_id] = {};
      salaryMap[s.employee_id][s.month] = parseFloat(s.amount);
    }

    const employeeRows = employees.map(e => {
      const ctc = e.annual_ctc ? parseFloat(e.annual_ctc) : null;
      const monthlyCTC = ctc ? Math.round(ctc / 12) : null;
      const joined = e.join_date ? new Date(e.join_date) : null;
      const exited = e.exit_date ? new Date(e.exit_date) : null;

      const actualSalaries = salaryMap[e.id] || {};
      const computedFlags = {};

      if (monthlyCTC) {
        for (const month of FY_MONTHS) {
          if (actualSalaries[month] != null) continue; // already has an actual entry
          const mStart = monthStart(month);
          const mEnd   = monthEnd(month);
          const activeStart = !joined || joined <= mEnd;
          const activeEnd   = !exited  || exited  >= mStart;
          if (activeStart && activeEnd) {
            actualSalaries[month] = monthlyCTC;
            computedFlags[month]  = true;
          }
        }
      }

      return {
        id: e.id, name: e.name, designation: e.designation,
        role_type: e.role_type, annual_ctc: ctc,
        join_date: e.join_date, exit_date: e.exit_date, status: e.status,
        salaries: actualSalaries,
        salaryComputed: computedFlags,
      };
    });

    const [lineItems] = await pool.query(
      'SELECT * FROM expense_line_items WHERE is_active=1 ORDER BY section, sort_order, name'
    );
    const [entries] = await pool.query(`
      SELECT line_item_id, month, actual_amount, budgeted_amount
      FROM expense_entries
      WHERE (fy_year = ? AND month BETWEEN 4 AND 12)
         OR (fy_year = ? AND month BETWEEN 1 AND 3)
    `, [fy, fy + 1]);

    const entryMap = {};
    for (const e of entries) {
      if (!entryMap[e.line_item_id]) entryMap[e.line_item_id] = {};
      entryMap[e.line_item_id][e.month] = {
        actual: e.actual_amount   != null ? parseFloat(e.actual_amount)   : null,
        budget: e.budgeted_amount != null ? parseFloat(e.budgeted_amount) : null,
      };
    }

    const opex  = lineItems.filter(l => l.section === 'opex') .map(l => ({ ...l, months: entryMap[l.id] || {} }));
    const capex = lineItems.filter(l => l.section === 'capex').map(l => ({ ...l, months: entryMap[l.id] || {} }));

    res.json({ employees: employeeRows, opex, capex });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

async function upsertSalary(req, res) {
  const { employee_id, month, fy_year, amount } = req.body;
  if (!employee_id || !month || !fy_year) return res.status(400).json({ error: 'employee_id, month, fy_year required' });
  try {
    await pool.query(`
      INSERT INTO employee_salary_entries (employee_id, month, fy_year, amount)
      VALUES (?,?,?,?)
      ON DUPLICATE KEY UPDATE amount=VALUES(amount)
    `, [employee_id, month, fy_year, amount ?? 0]);
    res.json({ ok: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

async function upsertEntry(req, res) {
  const { line_item_id, month, fy_year, actual_amount, budgeted_amount } = req.body;
  if (!line_item_id || !month || !fy_year) return res.status(400).json({ error: 'line_item_id, month, fy_year required' });
  try {
    await pool.query(`
      INSERT INTO expense_entries (line_item_id, month, fy_year, actual_amount, budgeted_amount)
      VALUES (?,?,?,?,?)
      ON DUPLICATE KEY UPDATE actual_amount=VALUES(actual_amount), budgeted_amount=VALUES(budgeted_amount)
    `, [line_item_id, month, fy_year, actual_amount ?? null, budgeted_amount ?? null]);
    res.json({ ok: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

async function listLineItems(req, res) {
  const [rows] = await pool.query('SELECT * FROM expense_line_items ORDER BY section, sort_order, name');
  res.json(rows);
}

async function createLineItem(req, res) {
  const { name, section, vendor_name, notes } = req.body;
  if (!name || !section) return res.status(400).json({ error: 'name and section required' });
  const [r] = await pool.query(
    'INSERT INTO expense_line_items (name, section, vendor_name, notes) VALUES (?,?,?,?)',
    [name, section, vendor_name||null, notes||null]
  );
  const [[row]] = await pool.query('SELECT * FROM expense_line_items WHERE id=?', [r.insertId]);
  res.status(201).json(row);
}

async function updateLineItem(req, res) {
  const { name, section, vendor_name, notes, is_active } = req.body;
  await pool.query(
    'UPDATE expense_line_items SET name=COALESCE(?,name), section=COALESCE(?,section), vendor_name=?, notes=?, is_active=COALESCE(?,is_active) WHERE id=?',
    [name, section, vendor_name||null, notes||null, is_active ?? null, req.params.id]
  );
  const [[row]] = await pool.query('SELECT * FROM expense_line_items WHERE id=?', [req.params.id]);
  res.json(row);
}

module.exports = { grid, upsertSalary, upsertEntry, listLineItems, createLineItem, updateLineItem };
