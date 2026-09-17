/**
 * Full-data seed for FY 2026-27 (fy_year = 2026 in DB).
 * Covers: customers, projects, revenue, employees, salaries,
 *         expense line items, expenses, proposals, sow_contracts,
 *         invoices, payments.
 */
require('dotenv').config();
const pool = require('./pool');

async function seed() {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('SET FOREIGN_KEY_CHECKS=0');

    // ── Wipe all transactional tables ────────────────────────────────────────
    const tables = [
      'payments','invoices','sow_contracts','proposals',
      'revenue_entries','employee_salary_entries',
      'expense_entries','expense_line_items',
      'projects','employees','customers',
      'revenue_types','project_types',
    ];
    for (const t of tables) {
      await conn.query(`DELETE FROM ${t}`);
      await conn.query(`ALTER TABLE ${t} AUTO_INCREMENT = 1`);
    }
    await conn.query('SET FOREIGN_KEY_CHECKS=1');

    // ── Revenue Types ────────────────────────────────────────────────────────
    const revTypes = ['Services','Billing','Incentive','OEM','License','Staffing'];
    for (let i = 0; i < revTypes.length; i++) {
      await conn.query('INSERT INTO revenue_types (name, sort_order) VALUES (?,?)', [revTypes[i], i]);
    }

    // ── Project Types ────────────────────────────────────────────────────────
    const projTypes = [
      'Cloud Migration','Application Development','Cloud Consulting',
      'Data Engineering','Managed Services','Platform Services',
      'Staffing','Greenfield Implementation','Billing','OEM Incentives',
    ];
    for (let i = 0; i < projTypes.length; i++) {
      await conn.query('INSERT INTO project_types (name, sort_order) VALUES (?,?)', [projTypes[i], i]);
    }

    const rtId = async name => { const [[r]] = await conn.query('SELECT id FROM revenue_types WHERE name=?', [name]); return r.id; };
    const ptId = async name => { const [[r]] = await conn.query('SELECT id FROM project_types WHERE name=?', [name]); return r.id; };

    const rt = {
      services:  await rtId('Services'),
      billing:   await rtId('Billing'),
      incentive: await rtId('Incentive'),
      oem:       await rtId('OEM'),
      license:   await rtId('License'),
      staffing:  await rtId('Staffing'),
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

    // ── Customers ────────────────────────────────────────────────────────────
    const insC = async (name, industry, cn, ce, cp) => {
      const [r] = await conn.query(
        'INSERT INTO customers (name, industry, contact_name, contact_email, contact_phone) VALUES (?,?,?,?,?)',
        [name, industry, cn, ce, cp]
      );
      return r.insertId;
    };

    const c = {
      tcs:      await insC('TCS Digital',          'Technology',    'Rajesh Kumar',  'rajesh@tcs.com',      '+91 98100 11001'),
      wipro:    await insC('Wipro Cloud',           'Technology',    'Priya Sharma',  'priya@wipro.com',     '+91 98200 22002'),
      halmar:   await insC('Halmar International',  'Manufacturing', 'John Smith',    'john@halmar.com',     '+91 98300 33003'),
      amphenol: await insC('Amphenol India',        'Electronics',   'Vikram Nair',   'vikram@amphenol.com', '+91 98400 44004'),
      elite:    await insC('Elite Elevators',       'Engineering',   'Suresh Menon',  'suresh@elite.com',    '+91 98500 55005'),
      infosys:  await insC('Infosys BPM',           'Technology',    'Anita Rao',     'anita@infosys.com',   '+91 98600 66006'),
    };

    // ── Projects (FY 2026-27, start dates in Apr 2026) ───────────────────────
    const insP = async (cid, name, rtid, ptid, cloud_provider, stage, tcv, start_date, end_date) => {
      const [r] = await conn.query(
        'INSERT INTO projects (customer_id, name, revenue_type_id, project_type_id, cloud_provider, stage, tcv, start_date, end_date) VALUES (?,?,?,?,?,?,?,?,?)',
        [cid, name, rtid, ptid, cloud_provider || null, stage, tcv, start_date, end_date || null]
      );
      return r.insertId;
    };

    const p = {
      tcs_migration:  await insP(c.tcs,      'Cloud Migration Phase 2',     rt.services,  pt.migration,  'AWS',         'customer', 6000000,  '2026-04-01', '2027-03-31'),
      tcs_billing:    await insP(c.tcs,      'Cloud Billing Services',       rt.billing,   pt.billing,    'AWS',         'customer',  288000,  '2026-04-01', '2027-03-31'),
      tcs_platform:   await insP(c.tcs,      'Platform Services',            rt.services,  pt.platform,   'AWS',         'customer', 2100000,  '2026-04-01', '2027-03-31'),
      wipro_managed:  await insP(c.wipro,    'Managed Services - Year 3',    rt.services,  pt.managed,    'Azure',       'customer', 5400000,  '2026-04-01', '2027-03-31'),
      wipro_data:     await insP(c.wipro,    'Data Engineering Pipeline v2', rt.services,  pt.data,       'Azure',       'customer', 2800000,  '2026-04-01', '2027-03-31'),
      halmar_appdev:  await insP(c.halmar,   'Application Development Ph2',  rt.services,  pt.appdev,     'AWS',         'customer', 3600000,  '2026-04-01', '2027-03-31'),
      halmar_billing: await insP(c.halmar,   'Billing & Provisioning',       rt.billing,   pt.billing,    'AWS',         'customer',  120000,  '2026-04-01', '2027-03-31'),
      amphenol_cons:  await insP(c.amphenol, 'Cloud Consulting',             rt.services,  pt.consulting, 'Multi-Cloud', 'prospect',  800000,  null,         null),
      amphenol_staff: await insP(c.amphenol, 'Staffing - Cloud Engineers',   rt.staffing,  pt.staffing,   null,          'prospect',  600000,  null,         null),
      elite_billing:  await insP(c.elite,    'Billing Services',             rt.billing,   pt.billing,    'Azure',       'customer',  300000,  '2026-04-01', '2027-03-31'),
      infosys_green:  await insP(c.infosys,  'Greenfield Cloud Setup',       rt.services,  pt.greenfield, 'GCP',         'prospect', 4500000,  null,         null),
      aws_oem:        await insP(c.tcs,      'AWS OEM Incentive FY27',       rt.oem,       pt.oem,        'AWS',         'customer',  750000,  '2026-04-01', '2027-03-31'),
    };

    // ── Revenue Entries (fy_year=2026) ───────────────────────────────────────
    // months 4-12 = Apr-Dec 2026 (actuals for Apr-Sep, projected Oct-Mar)
    // months 1-3  = Jan-Mar 2027 (projected)
    const insRev = async (project_id, month, actual, projected) => {
      await conn.query(
        'INSERT INTO revenue_entries (project_id, month, fy_year, actual_amount, projected_amount) VALUES (?,?,2026,?,?)',
        [project_id, month, actual ?? null, projected ?? null]
      );
    };

    // TCS Cloud Migration Ph2 — 6M/year → ~500k/mo actual Apr-Sep, projected rest
    for (const [m, a, pr] of [
      [4,520000,null],[5,490000,null],[6,510000,null],[7,530000,null],[8,505000,null],[9,525000,null],
      [10,null,500000],[11,null,500000],[12,null,500000],[1,null,500000],[2,null,500000],[3,null,500000],
    ]) await insRev(p.tcs_migration, m, a, pr);

    // TCS Billing — 24k/mo
    for (const [m, a, pr] of [
      [4,24000,null],[5,24000,null],[6,24000,null],[7,24000,null],[8,24000,null],[9,24000,null],
      [10,null,24000],[11,null,24000],[12,null,24000],[1,null,24000],[2,null,24000],[3,null,24000],
    ]) await insRev(p.tcs_billing, m, a, pr);

    // TCS Platform — 175k/mo
    for (const [m, a, pr] of [
      [4,175000,null],[5,175000,null],[6,180000,null],[7,175000,null],[8,175000,null],[9,180000,null],
      [10,null,175000],[11,null,175000],[12,null,175000],[1,null,175000],[2,null,175000],[3,null,175000],
    ]) await insRev(p.tcs_platform, m, a, pr);

    // Wipro Managed — 450k/mo
    for (const [m, a, pr] of [
      [4,450000,null],[5,455000,null],[6,440000,null],[7,460000,null],[8,450000,null],[9,465000,null],
      [10,null,450000],[11,null,450000],[12,null,450000],[1,null,450000],[2,null,450000],[3,null,450000],
    ]) await insRev(p.wipro_managed, m, a, pr);

    // Wipro Data — 233k/mo
    for (const [m, a, pr] of [
      [4,233333,null],[5,233333,null],[6,233333,null],[7,233333,null],[8,233333,null],[9,233333,null],
      [10,null,233333],[11,null,233333],[12,null,233333],[1,null,233333],[2,null,233333],[3,null,233333],
    ]) await insRev(p.wipro_data, m, a, pr);

    // Halmar App Dev — 300k/mo
    for (const [m, a, pr] of [
      [4,300000,null],[5,310000,null],[6,295000,null],[7,305000,null],[8,300000,null],[9,310000,null],
      [10,null,300000],[11,null,300000],[12,null,300000],[1,null,300000],[2,null,300000],[3,null,300000],
    ]) await insRev(p.halmar_appdev, m, a, pr);

    // Halmar Billing — 10k/mo
    for (const [m, a, pr] of [
      [4,10000,null],[5,10000,null],[6,10000,null],[7,10000,null],[8,10000,null],[9,10000,null],
      [10,null,10000],[11,null,10000],[12,null,10000],[1,null,10000],[2,null,10000],[3,null,10000],
    ]) await insRev(p.halmar_billing, m, a, pr);

    // Elite Billing — 25k/mo
    for (const [m, a, pr] of [
      [4,25000,null],[5,25000,null],[6,25000,null],[7,25000,null],[8,25000,null],[9,25000,null],
      [10,null,25000],[11,null,25000],[12,null,25000],[1,null,25000],[2,null,25000],[3,null,25000],
    ]) await insRev(p.elite_billing, m, a, pr);

    // AWS OEM — irregular incentive
    for (const [m, a, pr] of [
      [4,55000,null],[5,58000,null],[6,62000,null],[7,65000,null],[8,68000,null],[9,72000,null],
      [10,null,70000],[11,null,75000],[12,null,80000],[1,null,80000],[2,null,80000],[3,null,85000],
    ]) await insRev(p.aws_oem, m, a, pr);

    // Prospects — projected only
    await insRev(p.amphenol_cons,  10, null, 66667);
    await insRev(p.amphenol_cons,  11, null, 66667);
    await insRev(p.amphenol_cons,  12, null, 66667);
    await insRev(p.amphenol_staff, 11, null, 50000);
    await insRev(p.amphenol_staff, 12, null, 50000);
    await insRev(p.amphenol_staff,  1, null, 50000);
    await insRev(p.amphenol_staff,  2, null, 50000);
    await insRev(p.amphenol_staff,  3, null, 50000);
    await insRev(p.infosys_green,   1, null, 1500000);
    await insRev(p.infosys_green,   2, null, 1500000);
    await insRev(p.infosys_green,   3, null, 1500000);

    // ── Employees ────────────────────────────────────────────────────────────
    const insEmp = async (name, designation, role_type, annual_ctc, join_date, exit_date, sort_order) => {
      const [r] = await conn.query(
        'INSERT INTO employees (name, designation, role_type, annual_ctc, join_date, exit_date, sort_order) VALUES (?,?,?,?,?,?,?)',
        [name, designation, role_type, annual_ctc, join_date, exit_date || null, sort_order]
      );
      return r.insertId;
    };

    const emp = {
      karthik:  await insEmp('Karthik Pillai',          'CTO',                    'consultant', 3600000, '2024-04-01', null,         1),
      gowtham:  await insEmp('Gowtham Rajan',            'Cloud Architect',         'regular',   1320000, '2024-04-01', null,         2),
      rajan:    await insEmp('Rajan Krishnan',            'App Developer',           'regular',    540000, '2024-10-01', null,         3),
      praveen:  await insEmp('Praveen Kumar',             'Data Engineer',           'regular',    420000, '2024-11-01', null,         4),
      architect:await insEmp('Sneha Desai',               'Sr Solution Architect',   'regular',   3000000, '2025-09-01', null,         5),
      cloud_eng:await insEmp('Aarav Mehta',               'Sr Cloud Engineer',       'regular',   2400000, '2026-01-01', null,         6),
      intern1:  await insEmp('Intern - Backend 1',        'Intern',                  'part-time',  216000, '2026-04-01', null,         7),
      intern2:  await insEmp('Intern - Backend 2',        'Intern',                  'part-time',  216000, '2026-04-01', null,         8),
      exit_emp: await insEmp('Rohit Verma',               'QA Engineer',             'regular',    480000, '2025-06-01', '2026-05-31', 9),
    };

    // ── Salary Entries (fy_year=2026) ─────────────────────────────────────────
    const insSal = async (eid, month, amount) => {
      await conn.query(
        'INSERT INTO employee_salary_entries (employee_id, month, fy_year, amount) VALUES (?,?,2026,?)',
        [eid, month, amount]
      );
    };

    // Karthik: 3,00,000/mo all year
    for (const m of [4,5,6,7,8,9,10,11,12,1,2,3]) await insSal(emp.karthik, m, 300000);

    // Gowtham: 1,10,000/mo all year
    for (const m of [4,5,6,7,8,9,10,11,12,1,2,3]) await insSal(emp.gowtham, m, 110000);

    // Rajan: 45,000/mo all year
    for (const m of [4,5,6,7,8,9,10,11,12,1,2,3]) await insSal(emp.rajan, m, 45000);

    // Praveen: 35,000/mo all year
    for (const m of [4,5,6,7,8,9,10,11,12,1,2,3]) await insSal(emp.praveen, m, 35000);

    // Sneha (Architect): 2,50,000/mo all year
    for (const m of [4,5,6,7,8,9,10,11,12,1,2,3]) await insSal(emp.architect, m, 250000);

    // Aarav (Cloud Eng): 2,00,000/mo all year
    for (const m of [4,5,6,7,8,9,10,11,12,1,2,3]) await insSal(emp.cloud_eng, m, 200000);

    // Interns: 18,000/mo all year
    for (const m of [4,5,6,7,8,9,10,11,12,1,2,3]) {
      await insSal(emp.intern1, m, 18000);
      await insSal(emp.intern2, m, 18000);
    }

    // Rohit (exits May 2026): Apr–May only
    await insSal(emp.exit_emp, 4, 40000);
    await insSal(emp.exit_emp, 5, 40000);

    // ── Expense Line Items ───────────────────────────────────────────────────
    const insLI = async (name, section, vendor_name, sort_order) => {
      const [r] = await conn.query(
        'INSERT INTO expense_line_items (name, section, vendor_name, sort_order) VALUES (?,?,?,?)',
        [name, section, vendor_name || null, sort_order]
      );
      return r.insertId;
    };

    const li = {
      telephone: await insLI('Telephone',              'opex',  null,           1),
      rent:      await insLI('Office Rent',            'opex',  'DLF Office',   2),
      internet:  await insLI('Internet & Leased Line', 'opex',  'Airtel',       3),
      license:   await insLI('Software Licenses',      'opex',  null,           4),
      tne:       await insLI('Travel & Entertainment', 'opex',  null,           5),
      misc:      await insLI('Miscellaneous',          'opex',  null,           6),
      partner:   await insLI('Partnership Fees',       'opex',  'AWS Partner',  7),
      laptop:    await insLI('Laptop Purchase',        'capex', null,           1),
      server:    await insLI('Server / Cloud Infra',   'capex', 'AWS',          2),
      furniture: await insLI('Office Furniture',       'capex', null,           3),
    };

    // ── Expense Entries (fy_year=2026) ───────────────────────────────────────
    // actuals Apr-Sep 2026, budgeted for rest
    const insExp = async (liid, month, actual, budget) => {
      await conn.query(
        'INSERT INTO expense_entries (line_item_id, month, fy_year, actual_amount, budgeted_amount) VALUES (?,?,2026,?,?)',
        [liid, month, actual ?? null, budget ?? null]
      );
    };

    // Telephone 3,000/mo
    for (const [m,a] of [[4,3000],[5,3000],[6,2800],[7,3000],[8,3200],[9,3000],[10,null],[11,null],[12,null],[1,null],[2,null],[3,null]]) {
      await insExp(li.telephone, m, a, 3000);
    }
    // Office Rent 85,000/mo
    for (const [m,a] of [[4,85000],[5,85000],[6,85000],[7,85000],[8,85000],[9,85000],[10,null],[11,null],[12,null],[1,null],[2,null],[3,null]]) {
      await insExp(li.rent, m, a, 85000);
    }
    // Internet 10,000/mo
    for (const [m,a] of [[4,10200],[5,10200],[6,10200],[7,10200],[8,10200],[9,10200],[10,null],[11,null],[12,null],[1,null],[2,null],[3,null]]) {
      await insExp(li.internet, m, a, 10200);
    }
    // Software Licenses 72,000/mo
    for (const [m,a] of [[4,72000],[5,72000],[6,72000],[7,72000],[8,75000],[9,75000],[10,null],[11,null],[12,null],[1,null],[2,null],[3,null]]) {
      await insExp(li.license, m, a, 72000);
    }
    // T&E sporadic
    for (const [m,a,b] of [
      [4,12000,15000],[5,8000,15000],[6,22000,15000],[7,5000,15000],[8,18000,15000],[9,11000,15000],
      [10,null,15000],[11,null,15000],[12,null,15000],[1,null,15000],[2,null,15000],[3,null,15000],
    ]) await insExp(li.tne, m, a, b);
    // Misc 12,000/mo
    for (const [m,a] of [[4,11500],[5,12000],[6,13200],[7,12000],[8,11000],[9,12500],[10,null],[11,null],[12,null],[1,null],[2,null],[3,null]]) {
      await insExp(li.misc, m, a, 12000);
    }
    // Partnership fees annual in Apr
    await insExp(li.partner, 4, 180000, 180000);
    // CAPEX: Laptops in Apr (3 new hires × 1,80,000)
    await insExp(li.laptop, 4, 540000, 540000);
    // CAPEX: Server upgrade in Jul
    await insExp(li.server, 7, 1200000, 1200000);
    // CAPEX: Server (planned) in Jan
    await insExp(li.server, 1, null, 600000);

    // ── PROPOSALS ────────────────────────────────────────────────────────────
    const insProp = async (project_id, title, proposal_date, amount, status, notes) => {
      const [r] = await conn.query(
        'INSERT INTO proposals (project_id, title, proposal_date, amount, status, notes) VALUES (?,?,?,?,?,?)',
        [project_id, title, proposal_date, amount, status, notes || null]
      );
      return r.insertId;
    };

    const prop = {
      tcs_mig_p1:  await insProp(p.tcs_migration, 'Cloud Migration Ph2 — Initial Proposal', '2026-01-15', 6000000, 'accepted', 'Approved after 2 rounds of negotiation'),
      wipro_ms_p1: await insProp(p.wipro_managed,  'Managed Services Renewal FY27',          '2026-02-10', 5400000, 'accepted', 'Multi-year renewal'),
      wipro_de_p1: await insProp(p.wipro_data,     'Data Engineering v2 Proposal',           '2026-02-20', 2800000, 'accepted', null),
      halmar_p1:   await insProp(p.halmar_appdev,  'Application Development Phase 2',        '2026-02-28', 3600000, 'accepted', null),
      elite_p1:    await insProp(p.elite_billing,  'Billing Services Annual Proposal',       '2026-03-01', 300000,  'accepted', null),
      amp_cons_p1: await insProp(p.amphenol_cons,  'Cloud Consulting — Initial Scope',       '2026-08-10', 800000,  'sent',     'Awaiting approval'),
      amp_st_p1:   await insProp(p.amphenol_staff, 'Staffing — 4 Cloud Engineers',           '2026-09-05', 600000,  'draft',    null),
      inf_p1:      await insProp(p.infosys_green,  'Greenfield Cloud Platform Proposal',     '2026-07-20', 4500000, 'sent',     'Technical discussion ongoing'),
    };

    // ── SOW / CONTRACTS ──────────────────────────────────────────────────────
    const insSOW = async (project_id, title, proposal_id, contract_date, contract_value, signed_date, status, notes) => {
      const [r] = await conn.query(
        'INSERT INTO sow_contracts (project_id, title, proposal_id, contract_date, contract_value, signed_date, status, notes) VALUES (?,?,?,?,?,?,?,?)',
        [project_id, title, proposal_id, contract_date, contract_value, signed_date || null, status, notes || null]
      );
      return r.insertId;
    };

    const sow = {
      tcs_mig:   await insSOW(p.tcs_migration, 'SOW — Cloud Migration Ph2',       prop.tcs_mig_p1, '2026-03-01', 6000000, '2026-03-10', 'signed',   'Signed by VP Engineering'),
      wipro_ms:  await insSOW(p.wipro_managed,  'MSA Renewal FY2026-27',           prop.wipro_ms_p1,'2026-03-15', 5400000, '2026-03-20', 'signed',   null),
      wipro_de:  await insSOW(p.wipro_data,     'SOW — Data Engineering v2',       prop.wipro_de_p1,'2026-03-18', 2800000, '2026-03-22', 'signed',   null),
      halmar:    await insSOW(p.halmar_appdev,  'SOW — Application Development',   prop.halmar_p1,  '2026-03-25', 3600000, '2026-03-28', 'signed',   null),
      elite:     await insSOW(p.elite_billing,  'Billing Services Annual Contract', prop.elite_p1,  '2026-03-28', 300000,  '2026-03-30', 'signed',   null),
    };

    // ── INVOICES ─────────────────────────────────────────────────────────────
    const insInv = async (project_id, sow_id, invoice_number, invoice_date, due_date, amount, status, notes) => {
      const [r] = await conn.query(
        'INSERT INTO invoices (project_id, sow_id, invoice_number, invoice_date, due_date, amount, status, notes) VALUES (?,?,?,?,?,?,?,?)',
        [project_id, sow_id, invoice_number, invoice_date, due_date, amount, status, notes || null]
      );
      return r.insertId;
    };

    // TCS Migration invoices (quarterly) — Q1 paid, Q2 sent
    const inv = {
      tcs_q1: await insInv(p.tcs_migration, sow.tcs_mig, 'INV-TCS-2601', '2026-04-01', '2026-04-30', 1500000, 'paid',     'Q1 Apr-Jun'),
      tcs_q2: await insInv(p.tcs_migration, sow.tcs_mig, 'INV-TCS-2602', '2026-07-01', '2026-07-31', 1530000, 'paid',     'Q2 Jul-Sep'),
      tcs_q3: await insInv(p.tcs_migration, sow.tcs_mig, 'INV-TCS-2603', '2026-10-01', '2026-10-31', 1500000, 'sent',     'Q3 Oct-Dec'),
      tcs_q4: await insInv(p.tcs_migration, sow.tcs_mig, 'INV-TCS-2604', '2027-01-01', '2027-01-31', 1500000, 'draft',    'Q4 Jan-Mar'),
      // Wipro MS — monthly invoices (Apr-Sep paid, Oct sent)
      w_apr:  await insInv(p.wipro_managed,  sow.wipro_ms, 'INV-WIP-2601', '2026-04-01', '2026-04-30',  450000, 'paid',    null),
      w_may:  await insInv(p.wipro_managed,  sow.wipro_ms, 'INV-WIP-2602', '2026-05-01', '2026-05-31',  455000, 'paid',    null),
      w_jun:  await insInv(p.wipro_managed,  sow.wipro_ms, 'INV-WIP-2603', '2026-06-01', '2026-06-30',  440000, 'paid',    null),
      w_jul:  await insInv(p.wipro_managed,  sow.wipro_ms, 'INV-WIP-2604', '2026-07-01', '2026-07-31',  460000, 'paid',    null),
      w_aug:  await insInv(p.wipro_managed,  sow.wipro_ms, 'INV-WIP-2605', '2026-08-01', '2026-08-31',  450000, 'paid',    null),
      w_sep:  await insInv(p.wipro_managed,  sow.wipro_ms, 'INV-WIP-2606', '2026-09-01', '2026-09-30',  465000, 'paid',    null),
      w_oct:  await insInv(p.wipro_managed,  sow.wipro_ms, 'INV-WIP-2607', '2026-10-01', '2026-10-31',  450000, 'sent',    null),
      // Wipro DE — quarterly
      de_q1:  await insInv(p.wipro_data,     sow.wipro_de, 'INV-WDE-2601', '2026-04-01', '2026-04-30',  700000, 'paid',    'Q1'),
      de_q2:  await insInv(p.wipro_data,     sow.wipro_de, 'INV-WDE-2602', '2026-07-01', '2026-07-31',  700000, 'partially_paid', 'Q2 — partial receipt'),
      de_q3:  await insInv(p.wipro_data,     sow.wipro_de, 'INV-WDE-2603', '2026-10-01', '2026-10-31',  700000, 'sent',    'Q3'),
      // Halmar App Dev — milestone based
      hal_m1: await insInv(p.halmar_appdev,  sow.halmar,   'INV-HAL-2601', '2026-04-15', '2026-05-15', 1200000, 'paid',    'Milestone 1 — Kickoff & Design'),
      hal_m2: await insInv(p.halmar_appdev,  sow.halmar,   'INV-HAL-2602', '2026-07-15', '2026-08-15', 1200000, 'sent',    'Milestone 2 — Development'),
      hal_m3: await insInv(p.halmar_appdev,  sow.halmar,   'INV-HAL-2603', '2026-11-15', '2026-12-15', 1200000, 'draft',   'Milestone 3 — UAT & Go-live'),
      // Elite Billing — quarterly
      el_q1:  await insInv(p.elite_billing,  sow.elite,    'INV-ELT-2601', '2026-04-01', '2026-04-30',   75000, 'paid',    null),
      el_q2:  await insInv(p.elite_billing,  sow.elite,    'INV-ELT-2602', '2026-07-01', '2026-07-31',   75000, 'paid',    null),
      el_q3:  await insInv(p.elite_billing,  sow.elite,    'INV-ELT-2603', '2026-10-01', '2026-10-31',   75000, 'sent',    null),
      el_q4:  await insInv(p.elite_billing,  sow.elite,    'INV-ELT-2604', '2027-01-01', '2027-01-31',   75000, 'draft',   null),
    };

    // ── PAYMENTS ─────────────────────────────────────────────────────────────
    const insPay = async (project_id, invoice_id, payment_date, amount, mode, reference, notes) => {
      await conn.query(
        'INSERT INTO payments (project_id, invoice_id, payment_date, amount, mode, reference, notes) VALUES (?,?,?,?,?,?,?)',
        [project_id, invoice_id, payment_date, amount, mode, reference || null, notes || null]
      );
    };

    // TCS Q1 — paid in full
    await insPay(p.tcs_migration, inv.tcs_q1, '2026-04-28', 1500000, 'bank_transfer', 'NEFT2604280001', null);
    // TCS Q2 — paid in full
    await insPay(p.tcs_migration, inv.tcs_q2, '2026-07-29', 1530000, 'bank_transfer', 'NEFT2607290001', null);

    // Wipro MS — all 6 monthly payments
    await insPay(p.wipro_managed, inv.w_apr, '2026-04-29', 450000, 'bank_transfer', 'NEFT2604290002', null);
    await insPay(p.wipro_managed, inv.w_may, '2026-05-29', 455000, 'bank_transfer', 'NEFT2605290001', null);
    await insPay(p.wipro_managed, inv.w_jun, '2026-06-28', 440000, 'bank_transfer', 'NEFT2606280001', null);
    await insPay(p.wipro_managed, inv.w_jul, '2026-07-30', 460000, 'bank_transfer', 'NEFT2607300001', null);
    await insPay(p.wipro_managed, inv.w_aug, '2026-08-29', 450000, 'bank_transfer', 'NEFT2608290001', null);
    await insPay(p.wipro_managed, inv.w_sep, '2026-09-30', 465000, 'bank_transfer', 'NEFT2609300001', null);

    // Wipro DE — Q1 full, Q2 partial
    await insPay(p.wipro_data, inv.de_q1, '2026-04-30', 700000, 'bank_transfer', 'NEFT2604300001', null);
    await insPay(p.wipro_data, inv.de_q2, '2026-08-05', 350000, 'bank_transfer', 'NEFT2608050001', 'First tranche');

    // Halmar M1 — paid
    await insPay(p.halmar_appdev, inv.hal_m1, '2026-05-12', 1200000, 'bank_transfer', 'NEFT2605120001', null);

    // Elite Q1 + Q2
    await insPay(p.elite_billing, inv.el_q1, '2026-04-28', 75000, 'upi', 'UPI2604280001', null);
    await insPay(p.elite_billing, inv.el_q2, '2026-07-30', 75000, 'upi', 'UPI2607300001', null);

    await conn.commit();

    console.log('\n✅  FY 2026-27 seed complete!\n');
    console.log('  Customers        : 6');
    console.log('  Projects         : 12  (9 customer, 3 prospect)');
    console.log('  Revenue entries  : 12 projects × up to 12 months');
    console.log('  Employees        : 9   (8 active, 1 exited May 2026)');
    console.log('  Salary entries   : full FY coverage');
    console.log('  Expense items    : 10  (7 OPEX, 3 CAPEX)');
    console.log('  Expense entries  : actuals Apr-Sep, budgeted Oct-Mar');
    console.log('  Proposals        : 8   (5 accepted, 2 sent, 1 draft)');
    console.log('  SOW/Contracts    : 5   (all signed)');
    console.log('  Invoices         : 18  (paid/sent/partial/draft)');
    console.log('  Payments         : 13  (total collected)');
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
