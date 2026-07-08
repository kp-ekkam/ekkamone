require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool = require('./pool');

async function seedDemo() {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // ── Prospects ──────────────────────────────────────────────
    const prospects = [
      { company: 'Infosys BPM', contact: 'Ramesh Iyer', email: 'ramesh@infosysbpm.com', phone: '+91-9876543210', title: 'AWS Cloud Migration — 200 VMs', type: 'Cloud Migration', value: 4500000, close: '2025-08-31', stage: 'Proposal Sent', source: 'Referral' },
      { company: 'Hexaware Technologies', contact: 'Priya Nair', email: 'priya@hexaware.com', phone: '+91-9123456789', title: 'Data Lake on Azure', type: 'Data Engineering & Analytics', value: 3200000, close: '2025-09-15', stage: 'Negotiation', source: 'Inbound' },
      { company: 'Mphasis Ltd', contact: 'Sunil Menon', email: 'sunil@mphasis.com', phone: '+91-9988776655', title: 'Greenfield SaaS Platform on GCP', type: 'Cloud Greenfield Implementation', value: 7800000, close: '2025-10-30', stage: 'Qualified Lead', source: 'Partner' },
      { company: 'NIIT Technologies', contact: 'Anita Sharma', email: 'anita@niit.com', phone: '+91-9871234560', title: 'DevOps & Platform Engineering', type: 'Platform Services', value: 2100000, close: '2025-07-31', stage: 'Lost', source: 'Outbound' },
      { company: 'Zensar Technologies', contact: 'Vikram Rao', email: 'vikram@zensar.com', phone: '+91-9765432108', title: 'Application Modernisation', type: 'Application Development', value: 5600000, close: '2025-11-30', stage: 'Qualified Lead', source: 'Referral' },
    ];

    const prospectIds = [];
    for (const p of prospects) {
      const [r] = await conn.query(
        `INSERT INTO prospects (company_name,contact_name,contact_email,contact_phone,opportunity_title,opportunity_type,estimated_value,expected_close_date,stage,source,notes)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        [p.company, p.contact, p.email, p.phone, p.title, p.type, p.value, p.close, p.stage, p.source, 'Sample prospect added via demo seed.']
      );
      prospectIds.push({ id: r.insertId, ...p });
      await conn.query(
        'INSERT INTO prospect_stage_history (prospect_id, from_stage, to_stage, changed_by) VALUES (?,?,?,?)',
        [r.insertId, null, p.stage, 1]
      );
    }

    // ── Clients (convert first 2 won prospects) ────────────────
    const wonProspects = [
      { company: 'TCS Digital', contact: 'Kavitha Pillai', email: 'kavitha@tcs.com', phone: '+91-9900112233', cStart: '2025-04-01', cEnd: '2026-03-31', cValue: 12000000, cType: 'Retainer' },
      { company: 'Wipro Cloud', contact: 'Deepak Nambiar', email: 'deepak@wipro.com', phone: '+91-9811223344', cStart: '2025-05-01', cEnd: '2025-10-31', cValue: 6500000, cType: 'Fixed' },
    ];

    const clientIds = [];
    for (const c of wonProspects) {
      const [pr] = await conn.query(
        `INSERT INTO prospects (company_name,contact_name,contact_email,contact_phone,opportunity_title,opportunity_type,estimated_value,stage,source,notes)
         VALUES (?,?,?,?,?,?,?,'Won','Referral','Converted client.')`,
        [c.company, c.contact, c.email, c.phone, 'Managed Cloud Services', 'Managed Services - Infra', c.cValue]
      );
      const [cr] = await conn.query(
        `INSERT INTO clients (prospect_id,company_name,contact_name,contact_email,contact_phone,contract_start,contract_end,contract_value,contract_type,account_manager_id,status)
         VALUES (?,?,?,?,?,?,?,?,?,1,'active')`,
        [pr.insertId, c.company, c.contact, c.email, c.phone, c.cStart, c.cEnd, c.cValue, c.cType]
      );
      clientIds.push(cr.insertId);
    }

    // ── Revenue entries (Apr 2025 – Jun 2025 actuals, Jul–Mar projected) ──
    const FY = 2025;
    const revenueData = [
      // Actuals — Apr, May, Jun
      { cat: 'Cloud Consulting',                month: 4,  fy: FY, actual: 450000,  proj: null,    client: clientIds[0] },
      { cat: 'Cloud Migration',                  month: 4,  fy: FY, actual: 380000,  proj: null,    client: null },
      { cat: 'Managed Services - Infra',         month: 4,  fy: FY, actual: 1000000, proj: null,    client: clientIds[0] },
      { cat: 'OEM Incentives',                   month: 4,  fy: FY, actual: 85000,   proj: null,    client: null },
      { cat: 'Cloud Billing',                    month: 4,  fy: FY, actual: 220000,  proj: null,    client: clientIds[1] },

      { cat: 'Cloud Consulting',                month: 5,  fy: FY, actual: 520000,  proj: null,    client: clientIds[0] },
      { cat: 'Cloud Migration',                  month: 5,  fy: FY, actual: 410000,  proj: null,    client: null },
      { cat: 'Data Engineering & Analytics',     month: 5,  fy: FY, actual: 650000,  proj: null,    client: clientIds[1] },
      { cat: 'Managed Services - Infra',         month: 5,  fy: FY, actual: 1000000, proj: null,    client: clientIds[0] },
      { cat: 'OEM Incentives',                   month: 5,  fy: FY, actual: 92000,   proj: null,    client: null },

      { cat: 'Cloud Consulting',                month: 6,  fy: FY, actual: 480000,  proj: null,    client: null },
      { cat: 'Application Development',          month: 6,  fy: FY, actual: 730000,  proj: null,    client: clientIds[1] },
      { cat: 'Managed Services - Infra',         month: 6,  fy: FY, actual: 1000000, proj: null,    client: clientIds[0] },
      { cat: 'Cloud Billing',                    month: 6,  fy: FY, actual: 195000,  proj: null,    client: clientIds[1] },
      { cat: 'OEM Incentives',                   month: 6,  fy: FY, actual: 78000,   proj: null,    client: null },

      // Projections — Jul to Mar
      { cat: 'Cloud Consulting',                month: 7,  fy: FY, actual: null, proj: 550000,  client: null },
      { cat: 'Managed Services - Infra',         month: 7,  fy: FY, actual: null, proj: 1000000, client: clientIds[0] },
      { cat: 'Data Engineering & Analytics',     month: 7,  fy: FY, actual: null, proj: 700000,  client: null },

      { cat: 'Cloud Consulting',                month: 8,  fy: FY, actual: null, proj: 600000,  client: null },
      { cat: 'Managed Services - Infra',         month: 8,  fy: FY, actual: null, proj: 1000000, client: clientIds[0] },
      { cat: 'Application Development',          month: 8,  fy: FY, actual: null, proj: 800000,  client: null },

      { cat: 'Cloud Greenfield Implementation',  month: 9,  fy: FY, actual: null, proj: 1500000, client: null },
      { cat: 'Managed Services - Infra',         month: 9,  fy: FY, actual: null, proj: 1000000, client: clientIds[0] },
      { cat: 'OEM Incentives',                   month: 9,  fy: FY, actual: null, proj: 100000,  client: null },

      { cat: 'Cloud Consulting',                month: 10, fy: FY, actual: null, proj: 650000,  client: null },
      { cat: 'Cloud Greenfield Implementation',  month: 10, fy: FY, actual: null, proj: 1500000, client: null },
      { cat: 'Managed Services - Infra',         month: 10, fy: FY, actual: null, proj: 1000000, client: clientIds[0] },

      { cat: 'Data Engineering & Analytics',     month: 11, fy: FY, actual: null, proj: 900000,  client: null },
      { cat: 'Managed Services - Infra',         month: 11, fy: FY, actual: null, proj: 1000000, client: clientIds[0] },
      { cat: 'Platform Services',                month: 11, fy: FY, actual: null, proj: 400000,  client: null },

      { cat: 'Data Engineering & Analytics',     month: 12, fy: FY, actual: null, proj: 950000,  client: null },
      { cat: 'Managed Services - Infra',         month: 12, fy: FY, actual: null, proj: 1000000, client: clientIds[0] },
      { cat: 'Cloud Billing',                    month: 12, fy: FY, actual: null, proj: 250000,  client: null },

      { cat: 'Cloud Consulting',                month: 1,  fy: FY+1, actual: null, proj: 700000,  client: null },
      { cat: 'Managed Services - Infra',         month: 1,  fy: FY+1, actual: null, proj: 1000000, client: clientIds[0] },
      { cat: 'Application Development',          month: 1,  fy: FY+1, actual: null, proj: 900000,  client: null },

      { cat: 'Cloud Consulting',                month: 2,  fy: FY+1, actual: null, proj: 720000,  client: null },
      { cat: 'Managed Services - Infra',         month: 2,  fy: FY+1, actual: null, proj: 1000000, client: clientIds[0] },
      { cat: 'OEM Incentives',                   month: 2,  fy: FY+1, actual: null, proj: 120000,  client: null },

      { cat: 'Cloud Consulting',                month: 3,  fy: FY+1, actual: null, proj: 750000,  client: null },
      { cat: 'Managed Services - Infra',         month: 3,  fy: FY+1, actual: null, proj: 1000000, client: clientIds[0] },
      { cat: 'Platform Services',                month: 3,  fy: FY+1, actual: null, proj: 500000,  client: null },
    ];

    for (const r of revenueData) {
      await conn.query(
        `INSERT INTO revenue_entries (category,client_id,month,fy_year,actual_amount,projected_amount,currency,created_by)
         VALUES (?,?,?,?,?,?,'INR',1)`,
        [r.cat, r.client, r.month, r.fy, r.actual, r.proj]
      );
    }

    // ── Expenses (Apr–Jun actuals, rest budgeted) ──────────────
    const expenseData = [
      // Salaries — every month
      ...Array.from({length:12},(_,i)=>{ const m=i+4>12?i-8:i+4; const fy=i+4>12?FY+1:FY; return { cat:'Salaries', vendor:'Payroll', month:m, fy, actual: m<=6&&fy===FY?850000:null, budget:850000, type:'recurring' }; }),

      // Apr actuals
      { cat:'Software Licenses',      vendor:'Microsoft O365',    month:4, fy:FY, actual:45000,  budget:45000,  type:'recurring' },
      { cat:'Software Licenses',      vendor:'Claude AI',         month:4, fy:FY, actual:12000,  budget:12000,  type:'recurring' },
      { cat:'Cloud Consumption',      vendor:'AWS Internal',      month:4, fy:FY, actual:38000,  budget:40000,  type:'recurring' },
      { cat:'Partnership Fees',       vendor:'AWS APN',           month:4, fy:FY, actual:150000, budget:150000, type:'one-time' },
      { cat:'Operational Expenses',   vendor:'Office Supplies',   month:4, fy:FY, actual:8500,   budget:10000,  type:'one-time' },

      // May actuals
      { cat:'Software Licenses',      vendor:'Microsoft O365',    month:5, fy:FY, actual:45000,  budget:45000,  type:'recurring' },
      { cat:'Software Licenses',      vendor:'Claude AI',         month:5, fy:FY, actual:12000,  budget:12000,  type:'recurring' },
      { cat:'Cloud Consumption',      vendor:'AWS Internal',      month:5, fy:FY, actual:42000,  budget:40000,  type:'recurring' },
      { cat:'Training & Certification',vendor:'AWS Training',     month:5, fy:FY, actual:55000,  budget:60000,  type:'one-time' },
      { cat:'Travel & Entertainment', vendor:'Client Meetings',   month:5, fy:FY, actual:28000,  budget:30000,  type:'one-time' },

      // Jun actuals
      { cat:'Software Licenses',      vendor:'Microsoft O365',    month:6, fy:FY, actual:45000,  budget:45000,  type:'recurring' },
      { cat:'Software Licenses',      vendor:'Claude AI',         month:6, fy:FY, actual:12000,  budget:12000,  type:'recurring' },
      { cat:'Cloud Consumption',      vendor:'Azure Internal',    month:6, fy:FY, actual:31000,  budget:40000,  type:'recurring' },
      { cat:'Capital Expenditure',    vendor:'Dell Technologies', month:6, fy:FY, actual:185000, budget:200000, type:'one-time' },
      { cat:'Marketing Expenses',     vendor:'LinkedIn Ads',      month:6, fy:FY, actual:22000,  budget:25000,  type:'one-time' },

      // Projections Jul onwards (budget only)
      { cat:'Software Licenses',      vendor:'Microsoft O365',    month:7,  fy:FY,   actual:null, budget:45000,  type:'recurring' },
      { cat:'Cloud Consumption',      vendor:'AWS Internal',      month:7,  fy:FY,   actual:null, budget:40000,  type:'recurring' },
      { cat:'Consultant Fees',        vendor:'Contract Resource', month:7,  fy:FY,   actual:null, budget:120000, type:'one-time' },

      { cat:'Software Licenses',      vendor:'Microsoft O365',    month:8,  fy:FY,   actual:null, budget:45000,  type:'recurring' },
      { cat:'Training & Certification',vendor:'Azure Certs',      month:8,  fy:FY,   actual:null, budget:80000,  type:'one-time' },
      { cat:'Marketing Expenses',     vendor:'Conference Sponsorship', month:9, fy:FY, actual:null, budget:75000, type:'one-time' },
      { cat:'Partnership Fees',       vendor:'Microsoft MPN',     month:9,  fy:FY,   actual:null, budget:80000,  type:'one-time' },

      { cat:'Software Licenses',      vendor:'Microsoft O365',    month:10, fy:FY,   actual:null, budget:45000,  type:'recurring' },
      { cat:'Capital Expenditure',    vendor:'Apple MacBooks',    month:11, fy:FY,   actual:null, budget:280000, type:'one-time' },
      { cat:'Travel & Entertainment', vendor:'Client Events',     month:12, fy:FY,   actual:null, budget:45000,  type:'one-time' },
    ];

    for (const e of expenseData) {
      await conn.query(
        `INSERT INTO expense_entries (category,vendor_name,month,fy_year,actual_amount,budgeted_amount,expense_type,currency,created_by)
         VALUES (?,?,?,?,?,?,?,'INR',1)`,
        [e.cat, e.vendor, e.month, e.fy, e.actual, e.budget, e.type]
      );
    }

    // ── Headcount ───────────────────────────────────────────────
    const headcounts = [
      {month:4,fy:FY,count:8},{month:5,fy:FY,count:9},{month:6,fy:FY,count:9},
      {month:7,fy:FY,count:10},{month:8,fy:FY,count:10},{month:9,fy:FY,count:11},
      {month:10,fy:FY,count:11},{month:11,fy:FY,count:12},{month:12,fy:FY,count:12},
      {month:1,fy:FY+1,count:13},{month:2,fy:FY+1,count:13},{month:3,fy:FY+1,count:14},
    ];
    for (const h of headcounts) {
      await conn.query(
        'INSERT INTO headcount (month, fy_year, `count`) VALUES (?,?,?) ON DUPLICATE KEY UPDATE `count`=VALUES(`count`)',
        [h.month, h.fy, h.count]
      );
    }

    await conn.commit();
    console.log('✅ Demo data seeded successfully!');
    console.log('   - 5 prospects (various stages)');
    console.log('   - 2 active clients (TCS Digital, Wipro Cloud)');
    console.log('   - Revenue entries Apr 2025–Mar 2026 (3 months actuals + 9 projected)');
    console.log('   - Expense entries across all categories');
    console.log('   - Monthly headcount Apr 2025–Mar 2026');
  } catch (err) {
    await conn.rollback();
    console.error('❌ Seed failed:', err.message);
    process.exit(1);
  } finally {
    conn.release();
    await pool.end();
  }
}

seedDemo();
