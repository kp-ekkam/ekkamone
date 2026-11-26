const pool = require('../db/pool');
const bcrypt = require('bcryptjs');

// ── Helpers ───────────────────────────────────────────────────────────────────

function parseDate(v) {
  if (!v) return null;
  // Excel serial number
  if (typeof v === 'number') {
    const d = new Date(Math.round((v - 25569) * 86400 * 1000));
    return d.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  if (!s) return null;
  // Accept DD/MM/YYYY or YYYY-MM-DD
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) {
    const [d, m, y] = s.split('/');
    return `${y}-${m}-${d}`;
  }
  return s.slice(0, 10);
}

function parseNum(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = parseFloat(String(v).replace(/,/g, ''));
  return isNaN(n) ? null : n;
}

function str(v) {
  return v === null || v === undefined ? null : String(v).trim() || null;
}

// Build name→id lookup map from a table
async function buildLookup(conn, table, nameCol = 'name') {
  const [rows] = await conn.query(`SELECT id, ${nameCol} AS name FROM ${table}`);
  const map = {};
  rows.forEach(r => { map[r.name.toLowerCase().trim()] = r.id; });
  return map;
}

// ── Customers ─────────────────────────────────────────────────────────────────

async function importCustomers(req, res) {
  const rows = req.body.rows;
  if (!Array.isArray(rows) || rows.length === 0)
    return res.status(400).json({ error: 'No rows provided' });

  const results = { inserted: 0, skipped: 0, errors: [] };
  const conn = await pool.getConnection();
  try {
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const name = str(r.name || r.Name || r['Company Name']);
      if (!name) { results.errors.push(`Row ${i + 2}: name is required`); continue; }
      try {
        await conn.query(
          `INSERT INTO customers (name, industry, contact_name, contact_email, contact_phone, notes)
           VALUES (?,?,?,?,?,?)
           ON DUPLICATE KEY UPDATE industry=VALUES(industry), contact_name=VALUES(contact_name),
             contact_email=VALUES(contact_email), contact_phone=VALUES(contact_phone), notes=VALUES(notes)`,
          [name,
           str(r.industry || r.Industry),
           str(r.contact_name || r['Contact Name']),
           str(r.contact_email || r['Contact Email']),
           str(r.contact_phone || r['Contact Phone']),
           str(r.notes || r.Notes)]
        );
        results.inserted++;
      } catch (e) { results.errors.push(`Row ${i + 2}: ${e.message}`); results.skipped++; }
    }
    res.json(results);
  } finally { conn.release(); }
}

// ── Employees ─────────────────────────────────────────────────────────────────

async function importEmployees(req, res) {
  const rows = req.body.rows;
  if (!Array.isArray(rows) || rows.length === 0)
    return res.status(400).json({ error: 'No rows provided' });

  const results = { inserted: 0, skipped: 0, errors: [] };
  const conn = await pool.getConnection();
  try {
    let order = 1;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const name = str(r.name || r.Name);
      if (!name) { results.errors.push(`Row ${i + 2}: name is required`); continue; }
      try {
        await conn.query(
          `INSERT INTO employees (name, designation, role_type, annual_ctc, join_date, exit_date, sort_order)
           VALUES (?,?,?,?,?,?,?)
           ON DUPLICATE KEY UPDATE designation=VALUES(designation), role_type=VALUES(role_type),
             annual_ctc=VALUES(annual_ctc), join_date=VALUES(join_date), exit_date=VALUES(exit_date)`,
          [name,
           str(r.designation || r.Designation),
           str(r.role_type || r['Role Type'] || r['role type']) || 'regular',
           parseNum(r.annual_ctc || r['Annual CTC']),
           parseDate(r.join_date || r['Join Date']),
           parseDate(r.exit_date || r['Exit Date']),
           order++]
        );
        results.inserted++;
      } catch (e) { results.errors.push(`Row ${i + 2}: ${e.message}`); results.skipped++; }
    }
    res.json(results);
  } finally { conn.release(); }
}

// ── Projects ──────────────────────────────────────────────────────────────────

async function importProjects(req, res) {
  const rows = req.body.rows;
  if (!Array.isArray(rows) || rows.length === 0)
    return res.status(400).json({ error: 'No rows provided' });

  const results = { inserted: 0, skipped: 0, errors: [] };
  const conn = await pool.getConnection();
  try {
    const customers   = await buildLookup(conn, 'customers');
    const revTypes    = await buildLookup(conn, 'revenue_types');
    const projTypes   = await buildLookup(conn, 'project_types');
    const employees   = await buildLookup(conn, 'employees');

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const customerName = str(r.customer_name || r['Customer Name'] || r.customer);
      const projectName  = str(r.project_name  || r['Project Name']  || r.name || r.Name);

      if (!customerName || !projectName) {
        results.errors.push(`Row ${i + 2}: customer_name and project_name are required`); continue;
      }

      const customerId = customers[customerName.toLowerCase()];
      if (!customerId) {
        results.errors.push(`Row ${i + 2}: customer "${customerName}" not found — add it first`); results.skipped++; continue;
      }

      const rtName  = str(r.revenue_type  || r['Revenue Type']);
      const ptName  = str(r.project_type  || r['Project Type']);
      const ownerN  = str(r.account_owner || r['Account Owner']);
      const srcN    = str(r.sourced_by    || r['Sourced By']);
      const stage   = str(r.pipeline_stage|| r['Pipeline Stage'] || r.stage) || 'prospect';

      try {
        await conn.query(
          `INSERT INTO projects
             (customer_id, name, revenue_type_id, project_type_id, stage, pipeline_stage,
              tcv, probability, deal_source, close_date, account_owner_id, sourced_by_id, notes)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
           ON DUPLICATE KEY UPDATE
             revenue_type_id=VALUES(revenue_type_id), project_type_id=VALUES(project_type_id),
             tcv=VALUES(tcv), pipeline_stage=VALUES(pipeline_stage), stage=VALUES(stage),
             probability=VALUES(probability), deal_source=VALUES(deal_source),
             close_date=VALUES(close_date), notes=VALUES(notes)`,
          [customerId, projectName,
           rtName ? (revTypes[rtName.toLowerCase()] || null) : null,
           ptName ? (projTypes[ptName.toLowerCase()] || null) : null,
           stage === 'won' ? 'customer' : 'prospect',
           stage,
           parseNum(r.tcv || r.TCV),
           parseNum(r.probability || r.Probability),
           str(r.deal_source || r['Deal Source']),
           parseDate(r.close_date || r['Close Date']),
           ownerN ? (employees[ownerN.toLowerCase()] || null) : null,
           srcN   ? (employees[srcN.toLowerCase()]   || null) : null,
           str(r.notes || r.Notes)]
        );
        results.inserted++;
      } catch (e) { results.errors.push(`Row ${i + 2}: ${e.message}`); results.skipped++; }
    }
    res.json(results);
  } finally { conn.release(); }
}

// ── Revenue entries ───────────────────────────────────────────────────────────

async function importRevenue(req, res) {
  const rows = req.body.rows;
  if (!Array.isArray(rows) || rows.length === 0)
    return res.status(400).json({ error: 'No rows provided' });

  const results = { inserted: 0, skipped: 0, errors: [] };
  const conn = await pool.getConnection();
  try {
    // Build project lookup: "customer | project" → project_id
    const [projects] = await conn.query(`
      SELECT p.id, p.name AS project_name, c.name AS customer_name
      FROM projects p JOIN customers c ON c.id = p.customer_id
    `);
    const projMap = {};
    projects.forEach(p => {
      projMap[`${p.customer_name.toLowerCase()}|${p.project_name.toLowerCase()}`] = p.id;
    });

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const customerName = str(r.customer_name || r['Customer Name']);
      const projectName  = str(r.project_name  || r['Project Name']);
      const month   = parseInt(r.month  || r.Month);
      const fyYear  = parseInt(r.fy_year || r['FY Year'] || r['fy year']);

      if (!projectName || !month || !fyYear) {
        results.errors.push(`Row ${i + 2}: project_name, month, fy_year required`); continue;
      }

      const key = `${(customerName||'').toLowerCase()}|${projectName.toLowerCase()}`;
      const projectId = projMap[key];
      if (!projectId) {
        results.errors.push(`Row ${i + 2}: project "${projectName}" for customer "${customerName}" not found`);
        results.skipped++; continue;
      }

      try {
        await conn.query(
          `INSERT INTO revenue_entries (project_id, month, fy_year, actual_amount, projected_amount, notes)
           VALUES (?,?,?,?,?,?)
           ON DUPLICATE KEY UPDATE actual_amount=VALUES(actual_amount), projected_amount=VALUES(projected_amount), notes=VALUES(notes)`,
          [projectId, month, fyYear,
           parseNum(r.actual_amount || r['Actual Amount'] || r.actual),
           parseNum(r.projected_amount || r['Projected Amount'] || r.projected),
           str(r.notes || r.Notes)]
        );
        results.inserted++;
      } catch (e) { results.errors.push(`Row ${i + 2}: ${e.message}`); results.skipped++; }
    }
    res.json(results);
  } finally { conn.release(); }
}

// ── Salary entries ────────────────────────────────────────────────────────────

async function importSalaries(req, res) {
  const rows = req.body.rows;
  if (!Array.isArray(rows) || rows.length === 0)
    return res.status(400).json({ error: 'No rows provided' });

  const results = { inserted: 0, skipped: 0, errors: [] };
  const conn = await pool.getConnection();
  try {
    const employees = await buildLookup(conn, 'employees');

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const empName = str(r.employee_name || r['Employee Name'] || r.employee);
      const month   = parseInt(r.month  || r.Month);
      const fyYear  = parseInt(r.fy_year || r['FY Year'] || r['fy year']);
      const amount  = parseNum(r.amount || r.Amount || r.salary || r.Salary);

      if (!empName || !month || !fyYear) {
        results.errors.push(`Row ${i + 2}: employee_name, month, fy_year required`); continue;
      }

      const empId = employees[empName.toLowerCase()];
      if (!empId) {
        results.errors.push(`Row ${i + 2}: employee "${empName}" not found — add them first`);
        results.skipped++; continue;
      }

      try {
        await conn.query(
          `INSERT INTO employee_salary_entries (employee_id, month, fy_year, amount)
           VALUES (?,?,?,?)
           ON DUPLICATE KEY UPDATE amount=VALUES(amount)`,
          [empId, month, fyYear, amount || 0]
        );
        results.inserted++;
      } catch (e) { results.errors.push(`Row ${i + 2}: ${e.message}`); results.skipped++; }
    }
    res.json(results);
  } finally { conn.release(); }
}

// ── Expense entries ───────────────────────────────────────────────────────────

async function importExpenses(req, res) {
  const rows = req.body.rows;
  if (!Array.isArray(rows) || rows.length === 0)
    return res.status(400).json({ error: 'No rows provided' });

  const results = { inserted: 0, skipped: 0, errors: [] };
  const conn = await pool.getConnection();
  try {
    const lineItems = await buildLookup(conn, 'expense_line_items');

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const itemName = str(r.line_item || r['Line Item'] || r['Expense Item'] || r.category || r.Category);
      const month    = parseInt(r.month  || r.Month);
      const fyYear   = parseInt(r.fy_year || r['FY Year'] || r['fy year']);

      if (!itemName || !month || !fyYear) {
        results.errors.push(`Row ${i + 2}: line_item, month, fy_year required`); continue;
      }

      const lineItemId = lineItems[itemName.toLowerCase()];
      if (!lineItemId) {
        results.errors.push(`Row ${i + 2}: expense item "${itemName}" not found — add it in Expense Masters first`);
        results.skipped++; continue;
      }

      try {
        await conn.query(
          `INSERT INTO expense_entries (line_item_id, month, fy_year, actual_amount, budgeted_amount)
           VALUES (?,?,?,?,?)
           ON DUPLICATE KEY UPDATE actual_amount=VALUES(actual_amount), budgeted_amount=VALUES(budgeted_amount)`,
          [lineItemId, month, fyYear,
           parseNum(r.actual_amount || r['Actual Amount'] || r.actual),
           parseNum(r.budgeted_amount || r['Budgeted Amount'] || r.budget || r.Budget)]
        );
        results.inserted++;
      } catch (e) { results.errors.push(`Row ${i + 2}: ${e.message}`); results.skipped++; }
    }
    res.json(results);
  } finally { conn.release(); }
}

// ── Delivery Tasks ────────────────────────────────────────────────────────────

async function importDeliveryTasks(req, res) {
  const rows = req.body.rows;
  if (!Array.isArray(rows) || rows.length === 0)
    return res.status(400).json({ error: 'No rows provided' });

  const results = { inserted: 0, skipped: 0, errors: [] };
  const conn = await pool.getConnection();
  try {
    // Build lookup maps
    const [projRows] = await conn.query(`
      SELECT p.id, p.name AS project_name, c.name AS customer_name
      FROM projects p JOIN customers c ON c.id = p.customer_id
    `);
    // Key: "customer||project" (preferred) or just "project" (fallback)
    const projByFull = {}, projByName = {};
    for (const p of projRows) {
      const fullKey = `${p.customer_name.toLowerCase().trim()}||${p.project_name.toLowerCase().trim()}`;
      projByFull[fullKey] = p.id;
      if (!projByName[p.project_name.toLowerCase().trim()])
        projByName[p.project_name.toLowerCase().trim()] = p.id;
    }

    const empMap = await buildLookup(conn, 'employees');

    const VALID_STATUS   = new Set(['todo','in_progress','review','blocked','done']);
    const VALID_PRIORITY = new Set(['low','medium','high','critical']);

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      try {
        const projectName   = str(r.project_name   || r['Project Name']   || r['Project']);
        const customerName  = str(r.customer_name  || r['Customer Name']  || r['Customer']);
        const title         = str(r.title          || r['Title']          || r['Task Title'] || r['Task']);
        const description   = str(r.description    || r['Description']    || r['Desc']);
        const statusRaw     = str(r.status         || r['Status'])?.toLowerCase().replace(/[\s-]/g, '_') || 'todo';
        const priorityRaw   = str(r.priority       || r['Priority'])?.toLowerCase() || 'medium';
        const assignedName  = str(r.assigned_to    || r['Assigned To']    || r['Assignee']);
        const etaDate       = parseDate(r.eta_date || r['ETA']            || r['ETA Date'] || r['Due Date']);
        const initialNote   = str(r.initial_note   || r['Notes']          || r['Note']     || r['Update']);

        if (!projectName) { results.errors.push(`Row ${i + 2}: project_name is required`); results.skipped++; continue; }
        if (!title)        { results.errors.push(`Row ${i + 2}: title is required`);        results.skipped++; continue; }

        // Resolve project id — try full key first, fall back to name-only
        let projectId = null;
        if (customerName && projectName) {
          projectId = projByFull[`${customerName.toLowerCase()}||${projectName.toLowerCase()}`];
        }
        if (!projectId) projectId = projByName[projectName.toLowerCase()];
        if (!projectId) { results.errors.push(`Row ${i + 2}: project "${projectName}" not found`); results.skipped++; continue; }

        const status   = VALID_STATUS.has(statusRaw)     ? statusRaw   : 'todo';
        const priority = VALID_PRIORITY.has(priorityRaw) ? priorityRaw : 'medium';
        const assignedTo = assignedName ? (empMap[assignedName.toLowerCase()] ?? null) : null;

        const [existing] = await conn.query(
          `SELECT COUNT(*) AS cnt FROM delivery_tasks WHERE project_id = ? AND title = ?`,
          [projectId, title]
        );
        if (existing[0].cnt > 0) { results.skipped++; continue; }

        const [ins] = await conn.query(
          `INSERT INTO delivery_tasks (project_id, title, description, status, priority, assigned_to, eta_date, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(t2.sort_order),0)+1 FROM delivery_tasks t2 WHERE t2.project_id = ? AND t2.status = ?))`,
          [projectId, title, description, status, priority, assignedTo, etaDate || null, projectId, status]
        );

        if (initialNote) {
          await conn.query(
            `INSERT INTO delivery_updates (task_id, note) VALUES (?, ?)`,
            [ins.insertId, initialNote]
          );
        }

        results.inserted++;
      } catch (e) { results.errors.push(`Row ${i + 2}: ${e.message}`); results.skipped++; }
    }
    res.json(results);
  } finally { conn.release(); }
}

module.exports = {
  importCustomers,
  importEmployees,
  importProjects,
  importRevenue,
  importSalaries,
  importExpenses,
  importDeliveryTasks,
};
