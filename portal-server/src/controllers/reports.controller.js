const pool = require('../db/pool');

async function kpis(req, res) {
  const fy = parseInt(req.query.fy_year);
  if (!fy) return res.status(400).json({ error: 'fy_year is required' });
  const fyNext = fy + 1;

  try {
    // Revenue: actuals + projected per project for the FY (months 4–12 in fy, 1–3 in fy+1)
    const [revenueRows] = await pool.query(
      `SELECT
         p.id AS project_id,
         p.name AS project_name,
         cu.name AS customer_name,
         rt.name AS revenue_type,
         p.stage,
         re.month,
         re.fy_year,
         COALESCE(re.actual_amount, re.projected_amount, 0) AS amount,
         re.actual_amount
       FROM projects p
       JOIN customers cu ON cu.id = p.customer_id
       LEFT JOIN revenue_types rt ON rt.id = p.revenue_type_id
       LEFT JOIN revenue_entries re ON re.project_id = p.id
         AND ((re.month BETWEEN 4 AND 12 AND re.fy_year = ?)
           OR (re.month BETWEEN 1 AND 3  AND re.fy_year = ?))
       ORDER BY cu.name, p.name, re.month`,
      [fy, fyNext]
    );

    // Salary entries for the FY
    const [salaryRows] = await pool.query(
      `SELECT
         e.id, e.name,
         SUM(COALESCE(se.amount, 0)) AS total_salary
       FROM employees e
       LEFT JOIN employee_salary_entries se ON se.employee_id = e.id
         AND ((se.month BETWEEN 4 AND 12 AND se.fy_year = ?)
           OR (se.month BETWEEN 1 AND 3  AND se.fy_year = ?))
       GROUP BY e.id, e.name`,
      [fy, fyNext]
    );

    // OPEX + CAPEX expense entries
    const [expenseRows] = await pool.query(
      `SELECT
         eli.section,
         eli.name AS item_name,
         SUM(COALESCE(ee.actual_amount, ee.budgeted_amount, 0)) AS total
       FROM expense_line_items eli
       LEFT JOIN expense_entries ee ON ee.line_item_id = eli.id
         AND ((ee.month BETWEEN 4 AND 12 AND ee.fy_year = ?)
           OR (ee.month BETWEEN 1 AND 3  AND ee.fy_year = ?))
       GROUP BY eli.id, eli.section, eli.name
       ORDER BY eli.section, eli.sort_order`,
      [fy, fyNext]
    );

    // Monthly revenue breakdown (actual vs projected)
    const [monthlyRev] = await pool.query(
      `SELECT
         re.month,
         re.fy_year,
         SUM(COALESCE(re.actual_amount, 0)) AS actuals,
         SUM(COALESCE(re.projected_amount, 0)) AS projected
       FROM revenue_entries re
       WHERE (re.month BETWEEN 4 AND 12 AND re.fy_year = ?)
          OR (re.month BETWEEN 1 AND 3  AND re.fy_year = ?)
       GROUP BY re.month, re.fy_year
       ORDER BY re.fy_year, re.month`,
      [fy, fyNext]
    );

    // Revenue by revenue type
    const [revByType] = await pool.query(
      `SELECT rt.name AS revenue_type,
         SUM(COALESCE(re.actual_amount, re.projected_amount, 0)) AS total
       FROM revenue_entries re
       JOIN projects p ON p.id = re.project_id
       LEFT JOIN revenue_types rt ON rt.id = p.revenue_type_id
       WHERE (re.month BETWEEN 4 AND 12 AND re.fy_year = ?)
          OR (re.month BETWEEN 1 AND 3  AND re.fy_year = ?)
       GROUP BY rt.name ORDER BY total DESC`,
      [fy, fyNext]
    );

    // Revenue by customer
    const [revByCustomer] = await pool.query(
      `SELECT cu.name AS customer,
         SUM(COALESCE(re.actual_amount, re.projected_amount, 0)) AS total
       FROM revenue_entries re
       JOIN projects p ON p.id = re.project_id
       JOIN customers cu ON cu.id = p.customer_id
       WHERE (re.month BETWEEN 4 AND 12 AND re.fy_year = ?)
          OR (re.month BETWEEN 1 AND 3  AND re.fy_year = ?)
       GROUP BY cu.name ORDER BY total DESC`,
      [fy, fyNext]
    );

    // Active employees during FY
    const [empCount] = await pool.query(
      `SELECT COUNT(*) AS cnt FROM employees
       WHERE status = 'active'
         AND (join_date IS NULL OR join_date <= MAKEDATE(?, 1))
         AND (exit_date IS NULL OR exit_date > MAKEDATE(?, 1))`,
      [fyNext, fy]  // active at some point in the FY
    );

    // Summaries
    const totalRevenue   = revenueRows.reduce((s, r) => s + parseFloat(r.amount || 0), 0);
    const actualsYTD     = revenueRows.filter(r => r.actual_amount != null).reduce((s, r) => s + parseFloat(r.actual_amount || 0), 0);
    const totalSalary    = salaryRows.reduce((s, r) => s + parseFloat(r.total_salary || 0), 0);
    const opexTotal      = expenseRows.filter(r => r.section === 'opex').reduce((s, r) => s + parseFloat(r.total || 0), 0);
    const capexTotal     = expenseRows.filter(r => r.section === 'capex').reduce((s, r) => s + parseFloat(r.total || 0), 0);
    const totalExpenses  = totalSalary + opexTotal + capexTotal;
    const netProfit      = totalRevenue - totalExpenses;

    // Project stats
    const projectIds   = [...new Set(revenueRows.map(r => r.project_id))];
    const [allProjects] = await pool.query('SELECT stage FROM projects');
    const customerCount = allProjects.filter(p => p.stage === 'customer').length;
    const prospectCount = allProjects.filter(p => p.stage === 'prospect').length;

    res.json({
      fy_year: fy,
      summary: {
        totalRevenue,
        actualsYTD,
        totalExpenses,
        totalSalary,
        opexTotal,
        capexTotal,
        netProfit,
        netMarginPct: totalRevenue > 0 ? ((netProfit / totalRevenue) * 100).toFixed(1) : 0,
        customerCount,
        prospectCount,
        activeEmployees: empCount[0].cnt,
      },
      monthlyRevenue: monthlyRev,
      revenueByType: revByType,
      revenueByCustomer: revByCustomer,
      expenseBreakdown: expenseRows,
    });
  } catch (err) {
    console.error('KPI error:', err);
    res.status(500).json({ error: 'Server error' });
  }
}

module.exports = { kpis };
