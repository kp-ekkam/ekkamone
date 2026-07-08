const pool = require('../db/pool');

function fyMonths(fy_year) {
  const months = [];
  for (let m = 4; m <= 12; m++) months.push({ month: m, year: fy_year });
  for (let m = 1; m <= 3;  m++) months.push({ month: m, year: fy_year + 1 });
  return months;
}

async function summary(req, res) {
  const fy_year = parseInt(req.query.fy_year);
  const view    = req.query.view || 'full';
  const month   = req.query.month ? parseInt(req.query.month) : null;

  if (!fy_year) return res.status(400).json({ error: 'fy_year is required' });
  const fyNext = fy_year + 1;

  try {
    // Revenue entries joined to project → revenue_type
    const [revRows] = await pool.query(
      `SELECT rt.name AS category,
              re.month, re.fy_year,
              COALESCE(re.actual_amount, re.projected_amount, 0) AS amount
       FROM revenue_entries re
       JOIN projects p ON p.id = re.project_id
       LEFT JOIN revenue_types rt ON rt.id = p.revenue_type_id
       WHERE (re.month BETWEEN 4 AND 12 AND re.fy_year = ?)
          OR (re.month BETWEEN 1  AND 3  AND re.fy_year = ?)
       ORDER BY re.month`,
      [fy_year, fyNext]
    );

    // Salary entries per employee (treated as direct cost)
    const [salaryRows] = await pool.query(
      `SELECT e.name AS employee,
              se.month, se.fy_year,
              COALESCE(se.amount, 0) AS amount
       FROM employee_salary_entries se
       JOIN employees e ON e.id = se.employee_id
       WHERE (se.month BETWEEN 4 AND 12 AND se.fy_year = ?)
          OR (se.month BETWEEN 1  AND 3  AND se.fy_year = ?)
       ORDER BY se.month`,
      [fy_year, fyNext]
    );

    // OPEX + CAPEX expense entries
    const [expRows] = await pool.query(
      `SELECT eli.name AS category, eli.section,
              ee.month, ee.fy_year,
              COALESCE(ee.actual_amount, ee.budgeted_amount, 0) AS amount
       FROM expense_entries ee
       JOIN expense_line_items eli ON eli.id = ee.line_item_id
       WHERE (ee.month BETWEEN 4 AND 12 AND ee.fy_year = ?)
          OR (ee.month BETWEEN 1  AND 3  AND ee.fy_year = ?)
       ORDER BY ee.month`,
      [fy_year, fyNext]
    );

    const allMonths = fyMonths(fy_year);
    const byMonth = {};
    for (const { month: m, year: y } of allMonths) {
      byMonth[`${y}-${m}`] = {
        month: m, year: y,
        revenue: {},       // revenue_type → amount
        salary: 0,         // total payroll (direct cost)
        directCosts: {},   // currently just salary lumped in
        opex: {},          // opex line items
        capex: {},         // capex line items
      };
    }

    for (const row of revRows) {
      const key = `${row.fy_year}-${row.month}`;
      if (!byMonth[key]) continue;
      const cat = row.category || 'Other';
      byMonth[key].revenue[cat] = (byMonth[key].revenue[cat] || 0) + parseFloat(row.amount);
    }

    for (const row of salaryRows) {
      const key = `${row.fy_year}-${row.month}`;
      if (!byMonth[key]) continue;
      byMonth[key].salary += parseFloat(row.amount);
      byMonth[key].directCosts['Salaries'] = (byMonth[key].directCosts['Salaries'] || 0) + parseFloat(row.amount);
    }

    for (const row of expRows) {
      const key = `${row.fy_year}-${row.month}`;
      if (!byMonth[key]) continue;
      if (row.section === 'capex') {
        byMonth[key].capex[row.category] = (byMonth[key].capex[row.category] || 0) + parseFloat(row.amount);
      } else {
        byMonth[key].opex[row.category] = (byMonth[key].opex[row.category] || 0) + parseFloat(row.amount);
      }
    }

    const monthlyRows = Object.values(byMonth).map((b) => {
      const totalRevenue     = Object.values(b.revenue).reduce((s, v) => s + v, 0);
      const totalDirectCosts = Object.values(b.directCosts).reduce((s, v) => s + v, 0);
      const grossProfit      = totalRevenue - totalDirectCosts;
      const totalOpex        = Object.values(b.opex).reduce((s, v) => s + v, 0);
      const totalCapex       = Object.values(b.capex).reduce((s, v) => s + v, 0);
      const totalIndirect    = totalOpex + totalCapex;
      const netProfit        = grossProfit - totalIndirect;
      return {
        month: b.month, year: b.year,
        revenue: b.revenue,       totalRevenue,
        directCosts: b.directCosts, totalDirectCosts,
        grossProfit,
        grossMarginPct: totalRevenue ? +((grossProfit / totalRevenue) * 100).toFixed(2) : 0,
        opex: b.opex,   totalOpex,
        capex: b.capex, totalCapex,
        totalIndirect,
        netProfit,
        netMarginPct: totalRevenue ? +((netProfit / totalRevenue) * 100).toFixed(2) : 0,
      };
    });

    if (view === 'monthly' && month) {
      return res.json(monthlyRows.find((r) => r.month === month) || null);
    }
    if (view === 'ytd') {
      const now = new Date();
      const curFyM = (m => m >= 4 ? m - 4 : m + 8)(now.getMonth() + 1);
      const ytd = monthlyRows.filter((r) => {
        const fyM = r.month >= 4 ? r.month - 4 : r.month + 8;
        return fyM <= curFyM;
      });
      return res.json(aggregate(ytd));
    }

    return res.json({ months: monthlyRows, totals: aggregate(monthlyRows) });
  } catch (err) {
    console.error('P&L error:', err);
    res.status(500).json({ error: 'Server error' });
  }
}

function aggregate(rows) {
  const t = {
    totalRevenue: 0, totalDirectCosts: 0, grossProfit: 0,
    totalOpex: 0, totalCapex: 0, totalIndirect: 0, netProfit: 0,
    revenue: {}, directCosts: {}, opex: {}, capex: {},
  };
  for (const r of rows) {
    t.totalRevenue     += r.totalRevenue;
    t.totalDirectCosts += r.totalDirectCosts;
    t.grossProfit      += r.grossProfit;
    t.totalOpex        += r.totalOpex;
    t.totalCapex       += r.totalCapex;
    t.totalIndirect    += r.totalIndirect;
    t.netProfit        += r.netProfit;
    for (const [k,v] of Object.entries(r.revenue))     t.revenue[k]     = (t.revenue[k]     || 0) + v;
    for (const [k,v] of Object.entries(r.directCosts)) t.directCosts[k] = (t.directCosts[k] || 0) + v;
    for (const [k,v] of Object.entries(r.opex))        t.opex[k]        = (t.opex[k]        || 0) + v;
    for (const [k,v] of Object.entries(r.capex))       t.capex[k]       = (t.capex[k]       || 0) + v;
  }
  t.grossMarginPct = t.totalRevenue ? +((t.grossProfit / t.totalRevenue) * 100).toFixed(2) : 0;
  t.netMarginPct   = t.totalRevenue ? +((t.netProfit   / t.totalRevenue) * 100).toFixed(2) : 0;
  return t;
}

module.exports = { summary };
