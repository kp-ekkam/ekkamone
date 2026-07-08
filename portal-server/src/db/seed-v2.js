require('dotenv').config();
const pool = require('./pool');

async function seed() {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Revenue types
    const revenueTypes = [
      'Services', 'Billing', 'Incentive', 'OEM', 'License'
    ];
    for (let i = 0; i < revenueTypes.length; i++) {
      await conn.query(
        'INSERT IGNORE INTO revenue_types (name, sort_order) VALUES (?, ?)',
        [revenueTypes[i], i]
      );
    }

    // Project types
    const projectTypes = [
      'Cloud Migration', 'Application Development', 'Cloud Consulting',
      'Data Engineering', 'Managed Services', 'Platform Services',
      'Staffing', 'Greenfield Implementation', 'Billing', 'OEM Incentives'
    ];
    for (let i = 0; i < projectTypes.length; i++) {
      await conn.query(
        'INSERT IGNORE INTO project_types (name, sort_order) VALUES (?, ?)',
        [projectTypes[i], i]
      );
    }

    // Sample customers
    const [[rt_services]] = await conn.query("SELECT id FROM revenue_types WHERE name='Services'");
    const [[rt_billing]]  = await conn.query("SELECT id FROM revenue_types WHERE name='Billing'");
    const [[rt_oem]]      = await conn.query("SELECT id FROM revenue_types WHERE name='OEM'");
    const [[pt_migration]]= await conn.query("SELECT id FROM project_types WHERE name='Cloud Migration'");
    const [[pt_appdev]]   = await conn.query("SELECT id FROM project_types WHERE name='Application Development'");
    const [[pt_billing]]  = await conn.query("SELECT id FROM project_types WHERE name='Billing'");
    const [[pt_oem]]      = await conn.query("SELECT id FROM project_types WHERE name='OEM Incentives'");
    const [[pt_managed]]  = await conn.query("SELECT id FROM project_types WHERE name='Managed Services'");

    // Insert sample customers
    const [c1] = await conn.query(
      "INSERT INTO customers (name, industry, contact_name, contact_email) VALUES (?,?,?,?)",
      ['TCS Digital', 'Technology', 'Rajesh Kumar', 'rajesh@tcs.com']
    );
    const [c2] = await conn.query(
      "INSERT INTO customers (name, industry, contact_name, contact_email) VALUES (?,?,?,?)",
      ['Wipro Cloud', 'Technology', 'Priya Sharma', 'priya@wipro.com']
    );
    const [c3] = await conn.query(
      "INSERT INTO customers (name, industry, contact_name, contact_email) VALUES (?,?,?,?)",
      ['Halmar International', 'Manufacturing', 'John Smith', 'john@halmar.com']
    );

    // Insert sample projects
    const [p1] = await conn.query(
      'INSERT INTO projects (customer_id, name, revenue_type_id, project_type_id, stage, tcv) VALUES (?,?,?,?,?,?)',
      [c1.insertId, 'Cloud Migration Phase 1', rt_services.id, pt_migration.id, 'customer', 5000000]
    );
    const [p2] = await conn.query(
      'INSERT INTO projects (customer_id, name, revenue_type_id, project_type_id, stage, tcv) VALUES (?,?,?,?,?,?)',
      [c1.insertId, 'Cloud Billing Services', rt_billing.id, pt_billing.id, 'customer', 240000]
    );
    const [p3] = await conn.query(
      'INSERT INTO projects (customer_id, name, revenue_type_id, project_type_id, stage, tcv) VALUES (?,?,?,?,?,?)',
      [c2.insertId, 'Managed Services', rt_services.id, pt_managed.id, 'customer', 3000000]
    );
    const [p4] = await conn.query(
      'INSERT INTO projects (customer_id, name, revenue_type_id, project_type_id, stage, tcv) VALUES (?,?,?,?,?,?)',
      [c3.insertId, 'App Development', rt_services.id, pt_appdev.id, 'prospect', 1800000]
    );

    // Revenue entries for FY 2025 (Apr 2025 = month 4)
    const revData = [
      // p1: TCS Cloud Migration - actuals Apr-Jun, projected Jul onwards
      [p1.insertId, 4, 2025, 450000, null], [p1.insertId, 5, 2025, 520000, null],
      [p1.insertId, 6, 2025, 480000, null], [p1.insertId, 7, 2025, null, 500000],
      [p1.insertId, 8, 2025, null, 500000], [p1.insertId, 9, 2025, null, 500000],
      // p2: TCS Billing
      [p2.insertId, 10, 2025, null, 20000], [p2.insertId, 11, 2025, null, 20000],
      [p2.insertId, 12, 2025, null, 20000], [p2.insertId, 1, 2025, null, 20000],
      [p2.insertId, 2, 2025, null, 20000], [p2.insertId, 3, 2025, null, 20000],
      // p3: Wipro Managed Services
      [p3.insertId, 4, 2025, 380000, null], [p3.insertId, 5, 2025, 410000, null],
      [p3.insertId, 6, 2025, 395000, null], [p3.insertId, 7, 2025, null, 400000],
      // p4: Halmar Prospect
      [p4.insertId, 8, 2025, null, 500000], [p4.insertId, 9, 2025, null, 500000],
      [p4.insertId, 10, 2025, null, 500000],
    ];

    for (const [project_id, month, fy_year, actual, projected] of revData) {
      await conn.query(
        'INSERT IGNORE INTO revenue_entries (project_id, month, fy_year, actual_amount, projected_amount) VALUES (?,?,?,?,?)',
        [project_id, month, fy_year, actual, projected]
      );
    }

    // Sample employees
    const employees = [
      { name: 'Karthik', designation: 'CTO', role_type: 'consultant', annual_ctc: 3000000, join_date: '2024-04-01', sort_order: 1 },
      { name: 'Gowtham', designation: 'Cloud Architect', role_type: 'regular', annual_ctc: 1140000, join_date: '2024-04-01', sort_order: 2 },
      { name: 'Rajan', designation: 'App Developer', role_type: 'regular', annual_ctc: 455000, join_date: '2024-10-01', sort_order: 3 },
      { name: 'Praveen', designation: 'Data Engineer', role_type: 'regular', annual_ctc: 300000, join_date: '2024-11-01', sort_order: 4 },
      { name: 'To be hired - Intern BE', designation: 'Intern - BE', role_type: 'part-time', annual_ctc: 180000, join_date: '2025-07-01', sort_order: 5 },
      { name: 'To be hired - Sr Architect', designation: 'Sr Solution Architect', role_type: 'regular', annual_ctc: 3000000, join_date: '2025-09-01', sort_order: 6 },
    ];

    const empIds = [];
    for (const e of employees) {
      const [r] = await conn.query(
        'INSERT INTO employees (name, designation, role_type, annual_ctc, join_date, sort_order) VALUES (?,?,?,?,?,?)',
        [e.name, e.designation, e.role_type, e.annual_ctc, e.join_date, e.sort_order]
      );
      empIds.push(r.insertId);
    }

    // Monthly salaries for FY 2025
    // Karthik: 3,75,000/mo from Jul (consultant, paid monthly)
    const karthikSalaries = [[7,375000],[8,375000],[9,375000],[10,375000],[11,375000],[12,375000],[1,375000],[2,375000],[3,375000]];
    for (const [m, amt] of karthikSalaries) {
      await conn.query('INSERT IGNORE INTO employee_salary_entries (employee_id, month, fy_year, amount) VALUES (?,?,?,?)',
        [empIds[0], m, 2025, amt]);
    }
    // Gowtham: 95,000/mo from Apr
    for (const m of [4,5,6,7,8,9,10,11,12,1,2,3]) {
      const amt = m >= 4 || m <= 3 ? 95000 : 85500;
      await conn.query('INSERT IGNORE INTO employee_salary_entries (employee_id, month, fy_year, amount) VALUES (?,?,?,?)',
        [empIds[1], m, 2025, 85500]);
    }
    // Rajan: 37,917/mo from Oct
    for (const m of [10,11,12,1,2,3]) {
      await conn.query('INSERT IGNORE INTO employee_salary_entries (employee_id, month, fy_year, amount) VALUES (?,?,?,?)',
        [empIds[2], m, 2025, 37917]);
    }
    // Praveen: 25,000/mo from Nov
    for (const m of [11,12,1,2,3]) {
      await conn.query('INSERT IGNORE INTO employee_salary_entries (employee_id, month, fy_year, amount) VALUES (?,?,?,?)',
        [empIds[3], m, 2025, 25000]);
    }

    // Expense line items
    const lineItems = [
      { name: 'Telephone', section: 'opex', sort_order: 1 },
      { name: 'Office Rent', section: 'opex', vendor_name: 'Office Rent', sort_order: 2 },
      { name: 'Travel & Entertainment', section: 'opex', sort_order: 3 },
      { name: 'Miscellaneous', section: 'opex', sort_order: 4 },
      { name: 'Software Licenses', section: 'opex', sort_order: 5 },
      { name: 'Laptop Purchase', section: 'capex', sort_order: 1 },
      { name: 'Server / Infrastructure', section: 'capex', sort_order: 2 },
    ];

    const liIds = [];
    for (const li of lineItems) {
      const [r] = await conn.query(
        'INSERT INTO expense_line_items (name, section, vendor_name, sort_order) VALUES (?,?,?,?)',
        [li.name, li.section, li.vendor_name || null, li.sort_order]
      );
      liIds.push(r.insertId);
    }

    // Sample expense entries
    // Office Rent: 34,000/mo
    for (const m of [7,8,9,10,11,12,1,2,3]) {
      await conn.query('INSERT IGNORE INTO expense_entries (line_item_id, month, fy_year, actual_amount, budgeted_amount) VALUES (?,?,?,?,?)',
        [liIds[1], m, 2025, 34000, 34000]);
    }
    // T&E
    for (const m of [7,9,11,1,3]) {
      await conn.query('INSERT IGNORE INTO expense_entries (line_item_id, month, fy_year, actual_amount, budgeted_amount) VALUES (?,?,?,?,?)',
        [liIds[2], m, 2025, 10000, 10000]);
    }
    // Misc
    for (const m of [7,8,9,10,11,12,1,2,3]) {
      await conn.query('INSERT IGNORE INTO expense_entries (line_item_id, month, fy_year, actual_amount, budgeted_amount) VALUES (?,?,?,?,?)',
        [liIds[3], m, 2025, 10000, 10000]);
    }
    // Laptop (CAPEX) in Jul
    await conn.query('INSERT IGNORE INTO expense_entries (line_item_id, month, fy_year, actual_amount, budgeted_amount) VALUES (?,?,?,?,?)',
      [liIds[5], 7, 2025, 780000, 780000]);

    await conn.commit();
    console.log('✅ V2 seed data inserted successfully.');
  } catch (err) {
    await conn.rollback();
    console.error('❌ Seed failed:', err.message);
    process.exit(1);
  } finally {
    conn.release();
    await pool.end();
  }
}

seed();
