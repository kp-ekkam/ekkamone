require('dotenv').config();
const pool = require('./pool');

async function seed() {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('SET FOREIGN_KEY_CHECKS=0');

    // Clear all transactional + master data (keep users)
    for (const t of [
      'revenue_entries','employee_salary_entries','expense_entries',
      'expense_line_items','projects','employees','customers',
      'revenue_types','project_types'
    ]) {
      await conn.query(`DELETE FROM ${t}`);
      await conn.query(`ALTER TABLE ${t} AUTO_INCREMENT = 1`);
    }

    await conn.query('SET FOREIGN_KEY_CHECKS=1');

    // ── Revenue Types ─────────────────────────────────────────────────────────
    const revTypes = ['Services','Billing','Incentive','OEM','License','Staffing'];
    for (let i = 0; i < revTypes.length; i++) {
      await conn.query('INSERT INTO revenue_types (name, sort_order) VALUES (?,?)', [revTypes[i], i]);
    }

    // ── Project Types ─────────────────────────────────────────────────────────
    const projTypes = [
      'Cloud Migration','Application Development','Cloud Consulting',
      'Data Engineering','Managed Services','Platform Services',
      'Staffing','Greenfield Implementation','Billing','OEM Incentives'
    ];
    for (let i = 0; i < projTypes.length; i++) {
      await conn.query('INSERT INTO project_types (name, sort_order) VALUES (?,?)', [projTypes[i], i]);
    }

    // Helper to get IDs
    const rtId = async name => { const [[r]] = await conn.query('SELECT id FROM revenue_types WHERE name=?',[name]); return r.id; };
    const ptId = async name => { const [[r]] = await conn.query('SELECT id FROM project_types WHERE name=?',[name]); return r.id; };

    const rt = {
      services:   await rtId('Services'),
      billing:    await rtId('Billing'),
      incentive:  await rtId('Incentive'),
      oem:        await rtId('OEM'),
      license:    await rtId('License'),
      staffing:   await rtId('Staffing'),
    };
    const pt = {
      migration:  await ptId('Cloud Migration'),
      appdev:     await ptId('Application Development'),
      consulting: await ptId('Cloud Consulting'),
      data:       await ptId('Data Engineering'),
      managed:    await ptId('Managed Services'),
      platform:   await ptId('Platform Services'),
      staffing:   await ptId('Staffing'),
      greenfield: await ptId('Greenfield Implementation'),
      billing:    await ptId('Billing'),
      oem:        await ptId('OEM Incentives'),
    };

    // ── Customers ─────────────────────────────────────────────────────────────
    const insertCustomer = async (name, industry, contact_name, contact_email, contact_phone) => {
      const [r] = await conn.query(
        'INSERT INTO customers (name, industry, contact_name, contact_email, contact_phone) VALUES (?,?,?,?,?)',
        [name, industry, contact_name, contact_email, contact_phone]
      );
      return r.insertId;
    };

    const c = {
      tcs:      await insertCustomer('TCS Digital',           'Technology',    'Rajesh Kumar',   'rajesh@tcs.com',      '+91 98100 11001'),
      wipro:    await insertCustomer('Wipro Cloud',           'Technology',    'Priya Sharma',   'priya@wipro.com',     '+91 98200 22002'),
      halmar:   await insertCustomer('Halmar International',  'Manufacturing', 'John Smith',     'john@halmar.com',     '+91 98300 33003'),
      amphenol: await insertCustomer('Amphenol India',        'Electronics',   'Vikram Nair',    'vikram@amphenol.com', '+91 98400 44004'),
      elite:    await insertCustomer('Elite Elevators',       'Engineering',   'Suresh Menon',   'suresh@elite.com',    '+91 98500 55005'),
      infosys:  await insertCustomer('Infosys BPM',           'Technology',    'Anita Rao',      'anita@infosys.com',   '+91 98600 66006'),
    };

    // ── Projects ──────────────────────────────────────────────────────────────
    const insertProject = async (customer_id, name, revenue_type_id, project_type_id, stage, tcv, start_date) => {
      const [r] = await conn.query(
        'INSERT INTO projects (customer_id, name, revenue_type_id, project_type_id, stage, tcv, start_date) VALUES (?,?,?,?,?,?,?)',
        [customer_id, name, revenue_type_id, project_type_id, stage, tcv, start_date]
      );
      return r.insertId;
    };

    const p = {
      tcs_migration:  await insertProject(c.tcs,      'Cloud Migration Phase 1',     rt.services,  pt.migration,  'customer', 5000000,  '2025-04-01'),
      tcs_billing:    await insertProject(c.tcs,      'Cloud Billing Services',       rt.billing,   pt.billing,    'customer',  240000,  '2025-10-01'),
      tcs_platform:   await insertProject(c.tcs,      'Platform Services',            rt.services,  pt.platform,   'customer', 1800000,  '2025-07-01'),
      wipro_managed:  await insertProject(c.wipro,    'Managed Services - Year 2',    rt.services,  pt.managed,    'customer', 4800000,  '2025-04-01'),
      wipro_data:     await insertProject(c.wipro,    'Data Engineering Pipeline',    rt.services,  pt.data,       'customer', 2200000,  '2025-06-01'),
      halmar_appdev:  await insertProject(c.halmar,   'Application Development',      rt.services,  pt.appdev,     'customer', 1800000,  '2025-08-01'),
      halmar_billing: await insertProject(c.halmar,   'Billing & Provisioning',       rt.billing,   pt.billing,    'customer',   96000,  '2025-09-01'),
      amphenol_cons:  await insertProject(c.amphenol, 'Cloud Consulting',             rt.services,  pt.consulting, 'prospect',   50000,  null),
      amphenol_bill:  await insertProject(c.amphenol, 'Staffing - Engineers',         rt.staffing,  pt.staffing,   'prospect',   96000,  null),
      elite_billing:  await insertProject(c.elite,    'Billing Services',             rt.billing,   pt.billing,    'customer',  240000,  '2025-10-01'),
      infosys_green:  await insertProject(c.infosys,  'Greenfield Cloud Setup',       rt.services,  pt.greenfield, 'prospect', 3500000,  null),
      aws_oem:        await insertProject(c.tcs,      'AWS OEM Incentive',            rt.oem,       pt.oem,        'customer',  500000,  '2025-04-01'),
    };

    // ── Revenue Entries ───────────────────────────────────────────────────────
    // FY months: 4-12 in fy_year 2025, 1-3 in fy_year 2026
    const insRev = async (project_id, month, fy_year, actual, projected) => {
      await conn.query(
        'INSERT INTO revenue_entries (project_id, month, fy_year, actual_amount, projected_amount) VALUES (?,?,?,?,?)',
        [project_id, month, fy_year, actual ?? null, projected ?? null]
      );
    };

    // TCS Cloud Migration - large engagement, all 12 months
    await insRev(p.tcs_migration, 4, 2025, 450000, null);
    await insRev(p.tcs_migration, 5, 2025, 520000, null);
    await insRev(p.tcs_migration, 6, 2025, 480000, null);
    await insRev(p.tcs_migration, 7, 2025, 510000, null);
    await insRev(p.tcs_migration, 8, 2025, 495000, null);
    await insRev(p.tcs_migration, 9, 2025, 530000, null);
    await insRev(p.tcs_migration, 10,2025, 520000, null);
    await insRev(p.tcs_migration, 11,2025, 480000, null);
    await insRev(p.tcs_migration, 12,2025, 470000, null);
    await insRev(p.tcs_migration, 1, 2025, null, 500000);
    await insRev(p.tcs_migration, 2, 2025, null, 500000);
    await insRev(p.tcs_migration, 3, 2025, null, 500000);

    // TCS Billing - Oct onwards
    for (const [m, fy] of [[10,2025],[11,2025],[12,2025],[1,2025],[2,2025],[3,2025]]) {
      await insRev(p.tcs_billing, m, fy, m <= 12 ? 20000 : null, m <= 12 ? null : 20000);
    }

    // TCS Platform - Jul onwards
    await insRev(p.tcs_platform, 7, 2025, 150000, null);
    await insRev(p.tcs_platform, 8, 2025, 150000, null);
    await insRev(p.tcs_platform, 9, 2025, 150000, null);
    await insRev(p.tcs_platform, 10,2025, 150000, null);
    await insRev(p.tcs_platform, 11,2025, 150000, null);
    await insRev(p.tcs_platform, 12,2025, 150000, null);
    await insRev(p.tcs_platform, 1, 2025, null, 150000);
    await insRev(p.tcs_platform, 2, 2025, null, 150000);
    await insRev(p.tcs_platform, 3, 2025, null, 150000);

    // Wipro Managed Services - full year
    await insRev(p.wipro_managed, 4, 2025, 380000, null);
    await insRev(p.wipro_managed, 5, 2025, 410000, null);
    await insRev(p.wipro_managed, 6, 2025, 395000, null);
    await insRev(p.wipro_managed, 7, 2025, 420000, null);
    await insRev(p.wipro_managed, 8, 2025, 400000, null);
    await insRev(p.wipro_managed, 9, 2025, 415000, null);
    await insRev(p.wipro_managed, 10,2025, 405000, null);
    await insRev(p.wipro_managed, 11,2025, 420000, null);
    await insRev(p.wipro_managed, 12,2025, 400000, null);
    await insRev(p.wipro_managed, 1, 2025, null, 400000);
    await insRev(p.wipro_managed, 2, 2025, null, 400000);
    await insRev(p.wipro_managed, 3, 2025, null, 400000);

    // Wipro Data Engineering - Jun onwards
    await insRev(p.wipro_data, 6, 2025, 200000, null);
    await insRev(p.wipro_data, 7, 2025, 200000, null);
    await insRev(p.wipro_data, 8, 2025, 200000, null);
    await insRev(p.wipro_data, 9, 2025, 200000, null);
    await insRev(p.wipro_data, 10,2025, 200000, null);
    await insRev(p.wipro_data, 11,2025, 200000, null);
    await insRev(p.wipro_data, 12,2025, 200000, null);
    await insRev(p.wipro_data, 1, 2025, null, 200000);
    await insRev(p.wipro_data, 2, 2025, null, 200000);
    await insRev(p.wipro_data, 3, 2025, null, 200000);

    // Halmar App Dev - Aug onwards
    await insRev(p.halmar_appdev, 8, 2025, 500000, null);
    await insRev(p.halmar_appdev, 9, 2025, 500000, null);
    await insRev(p.halmar_appdev, 10,2025, 500000, null);
    await insRev(p.halmar_appdev, 11,2025, null, 500000);
    await insRev(p.halmar_appdev, 12,2025, null, 500000);
    await insRev(p.halmar_appdev, 1, 2025, null, 500000);
    await insRev(p.halmar_appdev, 2, 2025, null, 500000);
    await insRev(p.halmar_appdev, 3, 2025, null, 500000);

    // Halmar Billing - Sep onwards
    for (const [m,fy,a,pr] of [
      [9,2025,8000,null],[10,2025,8000,null],[11,2025,8000,null],[12,2025,8000,null],
      [1,2025,null,8000],[2,2025,null,8000],[3,2025,null,8000]
    ]) { await insRev(p.halmar_billing, m, fy, a, pr); }

    // Amphenol - prospects, future months
    await insRev(p.amphenol_cons, 10,2025, null, 5000);
    await insRev(p.amphenol_bill, 10,2025, null, 8000);
    await insRev(p.amphenol_bill, 11,2025, null, 8000);
    await insRev(p.amphenol_bill, 12,2025, null, 8000);
    await insRev(p.amphenol_bill, 1, 2025, null, 8000);
    await insRev(p.amphenol_bill, 2, 2025, null, 8000);
    await insRev(p.amphenol_bill, 3, 2025, null, 8000);

    // Elite Billing
    for (const [m,fy,a,pr] of [
      [10,2025,20000,null],[11,2025,20000,null],[12,2025,20000,null],
      [1,2025,null,20000],[2,2025,null,20000],[3,2025,null,20000]
    ]) { await insRev(p.elite_billing, m, fy, a, pr); }

    // Infosys Greenfield - prospect, future
    await insRev(p.infosys_green, 1, 2025, null, 1000000);
    await insRev(p.infosys_green, 2, 2025, null, 1000000);
    await insRev(p.infosys_green, 3, 2025, null, 1500000);

    // AWS OEM Incentive
    await insRev(p.aws_oem, 4, 2025, 41500, null);
    await insRev(p.aws_oem, 5, 2025, 38000, null);
    await insRev(p.aws_oem, 6, 2025, 42000, null);
    await insRev(p.aws_oem, 7, 2025, 45000, null);
    await insRev(p.aws_oem, 8, 2025, 48000, null);
    await insRev(p.aws_oem, 9, 2025, 50000, null);
    await insRev(p.aws_oem, 10,2025, 52000, null);
    await insRev(p.aws_oem, 11,2025, 55000, null);
    await insRev(p.aws_oem, 12,2025, 58000, null);
    await insRev(p.aws_oem, 1, 2025, null, 60000);
    await insRev(p.aws_oem, 2, 2025, null, 65000);
    await insRev(p.aws_oem, 3, 2025, null, 70000);

    // ── Employees ─────────────────────────────────────────────────────────────
    const insEmp = async (name, designation, role_type, annual_ctc, join_date, exit_date, sort_order) => {
      const [r] = await conn.query(
        'INSERT INTO employees (name, designation, role_type, annual_ctc, join_date, exit_date, sort_order) VALUES (?,?,?,?,?,?,?)',
        [name, designation, role_type, annual_ctc, join_date, exit_date || null, sort_order]
      );
      return r.insertId;
    };

    const emp = {
      karthik:   await insEmp('Karthik Pillai',    'CTO',                   'consultant', 3000000, '2024-04-01', null, 1),
      gowtham:   await insEmp('Gowtham Rajan',     'Cloud Architect',       'regular',    1140000, '2024-04-01', null, 2),
      rajan:     await insEmp('Rajan Krishnan',    'App Developer',         'regular',     455000, '2024-10-01', null, 3),
      praveen:   await insEmp('Praveen Kumar',     'Data Engineer',         'regular',     300000, '2024-11-01', null, 4),
      intern1:   await insEmp('To be hired - Intern BE 1',  'Intern - BE', 'part-time',   180000, '2025-07-01', null, 5),
      intern2:   await insEmp('To be hired - Intern BE 2',  'Intern - BE', 'part-time',   180000, '2025-07-01', null, 6),
      architect: await insEmp('To be hired - Sr Architect', 'Sr Solution Architect', 'regular', 3000000, '2025-09-01', null, 7),
      engineer1: await insEmp('To be hired - Sr Cloud Eng', 'Sr Cloud Engineer', 'regular', 2400000, '2026-01-01', null, 8),
    };

    // ── Employee Salary Entries (FY 2025, all applicable months) ─────────────
    const insSal = async (employee_id, month, fy_year, amount) => {
      await conn.query(
        'INSERT INTO employee_salary_entries (employee_id, month, fy_year, amount) VALUES (?,?,?,?)',
        [employee_id, month, fy_year, amount]
      );
    };

    // Karthik: 3,75,000/mo (consultant, from Apr)
    for (const [m,fy] of [[4,2025],[5,2025],[6,2025],[7,2025],[8,2025],[9,2025],[10,2025],[11,2025],[12,2025],[1,2026],[2,2026],[3,2026]]) {
      await insSal(emp.karthik, m, fy, 375000);
    }

    // Gowtham: 95,000/mo from Apr (got increment in Jul to 1,05,000)
    for (const [m,fy,amt] of [
      [4,2025,95000],[5,2025,95000],[6,2025,95000],
      [7,2025,105000],[8,2025,105000],[9,2025,105000],
      [10,2025,105000],[11,2025,105000],[12,2025,105000],
      [1,2026,105000],[2,2026,105000],[3,2026,105000]
    ]) { await insSal(emp.gowtham, m, fy, amt); }

    // Rajan: 37,917/mo from Oct
    for (const [m,fy] of [[10,2025],[11,2025],[12,2025],[1,2026],[2,2026],[3,2026]]) {
      await insSal(emp.rajan, m, fy, 37917);
    }

    // Praveen: 25,000/mo from Nov
    for (const [m,fy] of [[11,2025],[12,2025],[1,2026],[2,2026],[3,2026]]) {
      await insSal(emp.praveen, m, fy, 25000);
    }

    // Interns: 15,000/mo from Jul
    for (const [m,fy] of [[7,2025],[8,2025],[9,2025],[10,2025],[11,2025],[12,2025],[1,2026],[2,2026],[3,2026]]) {
      await insSal(emp.intern1, m, fy, 15000);
      await insSal(emp.intern2, m, fy, 15000);
    }

    // Sr Architect: 2,50,000/mo from Sep
    for (const [m,fy] of [[9,2025],[10,2025],[11,2025],[12,2025],[1,2026],[2,2026],[3,2026]]) {
      await insSal(emp.architect, m, fy, 250000);
    }

    // Sr Cloud Engineer: 2,00,000/mo from Jan
    for (const [m,fy] of [[1,2026],[2,2026],[3,2026]]) {
      await insSal(emp.engineer1, m, fy, 200000);
    }

    // ── Expense Line Items ────────────────────────────────────────────────────
    const insLI = async (name, section, vendor_name, sort_order) => {
      const [r] = await conn.query(
        'INSERT INTO expense_line_items (name, section, vendor_name, sort_order) VALUES (?,?,?,?)',
        [name, section, vendor_name || null, sort_order]
      );
      return r.insertId;
    };

    const li = {
      telephone: await insLI('Telephone',             'opex', null,             1),
      rent:      await insLI('Office Rent',           'opex', 'DLF Office Park',2),
      internet:  await insLI('Internet & Leased Line','opex', 'Airtel',         3),
      license:   await insLI('Software Licenses',     'opex', null,             4),
      tne:       await insLI('Travel & Entertainment','opex', null,             5),
      misc:      await insLI('Miscellaneous',         'opex', null,             6),
      partner:   await insLI('Partnership Fees',      'opex', 'AWS Partner',    7),
      laptop:    await insLI('Laptop Purchase',       'capex', null,            1),
      server:    await insLI('Server / Cloud Infra',  'capex', 'AWS',           2),
      furniture: await insLI('Office Furniture',      'capex', null,            3),
    };

    // ── Expense Entries ───────────────────────────────────────────────────────
    const insExp = async (line_item_id, month, fy_year, actual, budget) => {
      await conn.query(
        'INSERT INTO expense_entries (line_item_id, month, fy_year, actual_amount, budgeted_amount) VALUES (?,?,?,?,?)',
        [line_item_id, month, fy_year, actual ?? null, budget ?? null]
      );
    };

    // Telephone: 2,500/mo all year
    for (const [m,fy] of [[4,2025],[5,2025],[6,2025],[7,2025],[8,2025],[9,2025],[10,2025],[11,2025],[12,2025],[1,2026],[2,2026],[3,2026]]) {
      const isPast = (fy === 2025 && m >= 4) || (fy === 2026 && m <= 6);
      await insExp(li.telephone, m, fy, m <= 12 && fy===2025 ? 2500 : null, 2500);
    }

    // Office Rent: 34,000/mo from Jul (moved office)
    for (const [m,fy,a,b] of [
      [7,2025,34000,34000],[8,2025,34000,34000],[9,2025,34000,34000],
      [10,2025,34000,34000],[11,2025,34000,34000],[12,2025,34000,34000],
      [1,2026,null,85000],[2,2026,null,85000],[3,2026,null,85000]  // rent increase projected
    ]) { await insExp(li.rent, m, fy, a, b); }

    // Internet: 8,500/mo all year
    for (const [m,fy] of [[4,2025],[5,2025],[6,2025],[7,2025],[8,2025],[9,2025],[10,2025],[11,2025],[12,2025],[1,2026],[2,2026],[3,2026]]) {
      await insExp(li.internet, m, fy, fy===2025 ? 8500 : null, 8500);
    }

    // Software Licenses: 57,000/mo
    for (const [m,fy] of [[4,2025],[5,2025],[6,2025],[7,2025],[8,2025],[9,2025],[10,2025],[11,2025],[12,2025],[1,2026],[2,2026],[3,2026]]) {
      await insExp(li.license, m, fy, fy===2025 ? 57000 : null, 57000);
    }

    // T&E: sporadic
    for (const [m,fy,a,b] of [
      [4,2025,0,10000],[5,2025,15000,10000],[6,2025,8000,10000],
      [7,2025,10000,10000],[8,2025,0,10000],[9,2025,22000,10000],
      [10,2025,10000,10000],[11,2025,5000,10000],[12,2025,18000,10000],
      [1,2026,null,10000],[2,2026,null,10000],[3,2026,null,10000]
    ]) { await insExp(li.tne, m, fy, a||null, b); }

    // Misc: 10,000/mo
    for (const [m,fy] of [[4,2025],[5,2025],[6,2025],[7,2025],[8,2025],[9,2025],[10,2025],[11,2025],[12,2025],[1,2026],[2,2026],[3,2026]]) {
      await insExp(li.misc, m, fy, fy===2025 ? 10000 : null, 10000);
    }

    // Partnership Fees: 1,50,000 in Apr
    await insExp(li.partner, 4, 2025, 150000, 150000);

    // CAPEX: Laptops in Jul (5 × 1,56,000 = 7,80,000)
    await insExp(li.laptop, 7, 2025, 780000, 780000);

    // CAPEX: Server in Oct
    await insExp(li.server, 10, 2025, 150000, 150000);

    // CAPEX: Office furniture in Apr
    await insExp(li.furniture, 4, 2025, 85000, 85000);

    // CAPEX: Planned server upgrade in Jan
    await insExp(li.server, 1, 2026, null, 1000000);

    await conn.commit();
    console.log('✅ Sample data loaded successfully!');
    console.log('   Customers : 6');
    console.log('   Projects  : 12 (9 customer + 3 prospect)');
    console.log('   Revenue entries: 12 projects × up to 12 months');
    console.log('   Employees : 8 (4 active + 4 planned hires)');
    console.log('   Expense line items: 10 (7 OPEX + 3 CAPEX)');
    console.log('   Expense entries: full FY coverage');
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
