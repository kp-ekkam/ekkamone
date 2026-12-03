const pool = require('../db/pool');
const { monthlyRate: tcvMonthlyRate } = require('../utils/tcv');

async function kpis(req, res) {
  const fy = parseInt(req.query.fy_year);
  if (!fy) return res.status(400).json({ error: 'fy_year is required' });
  const fyNext = fy + 1;

  // Calendar helpers
  const now = new Date();
  function calYear(month) { return month >= 4 ? fy : fyNext; }
  function mStart(month)  { return new Date(calYear(month), month - 1, 1); }
  function mEnd(month)    { return new Date(calYear(month), month, 0); }
  // True for Apr–<currentMonth> (same cutoff as P&L YTD view)
  function isYTD(month) {
    const yr = calYear(month);
    return yr < now.getFullYear() ||
      (yr === now.getFullYear() && month <= now.getMonth() + 1);
  }
  const FY_MONTHS_LIST = [4,5,6,7,8,9,10,11,12,1,2,3];

  try {
    // All non-lost projects (for auto-distribution of TCV across months).
    // JOIN customers so orphaned projects are excluded — same set the Revenue grid shows.
    const [projectRows] = await pool.query(`
      SELECT p.id, p.stage, p.tcv, p.start_date, p.end_date,
             c.name AS customer_name, rt.name AS revenue_type
      FROM projects p
      JOIN customers c ON c.id = p.customer_id
      LEFT JOIN revenue_types rt ON rt.id = p.revenue_type_id
      WHERE p.stage != 'lost'
    `);

    // All revenue_entries for the FY (manual actuals + projected)
    const [rawEntries] = await pool.query(`
      SELECT project_id, month, fy_year, actual_amount, projected_amount
      FROM revenue_entries
      WHERE (fy_year = ? AND month BETWEEN 4 AND 12)
         OR (fy_year = ? AND month BETWEEN 1 AND 3)
    `, [fy, fyNext]);

    // Build per-project entry map
    const entryMap = {};
    for (const e of rawEntries) {
      if (!entryMap[e.project_id]) entryMap[e.project_id] = {};
      entryMap[e.project_id][e.month] = {
        actual:    e.actual_amount    != null ? parseFloat(e.actual_amount)    : null,
        projected: e.projected_amount != null ? parseFloat(e.projected_amount) : null,
      };
    }

    // Compute revenue totals with same auto-distribution logic as the revenue grid
    const monthlyBuckets = {};
    for (const m of FY_MONTHS_LIST) monthlyBuckets[m] = { actuals: 0, projected: 0 };

    let totalRevenue = 0, actualsYTD = 0;
    // Per-customer / per-type totals use the same figures as totalRevenue
    const byCustomer = new Map(), byType = new Map();

    for (const p of projectRows) {
      const before = totalRevenue;
      const tcv   = p.tcv        ? parseFloat(p.tcv)        : null;
      const start = p.start_date ? new Date(p.start_date)   : null;
      const end   = p.end_date   ? new Date(p.end_date)     : null;

      const monthlyRate = tcvMonthlyRate(tcv, start, end);

      for (const month of FY_MONTHS_LIST) {
        const entry = entryMap[p.id]?.[month];
        if (entry) {
          const amt = entry.actual ?? entry.projected ?? 0;
          totalRevenue += amt;
          // YTD: use best estimate (actual ?? projected) for months up to current — matches P&L YTD
          if (isYTD(month)) actualsYTD += amt;
          if (entry.actual != null) {
            monthlyBuckets[month].actuals += entry.actual;
          } else {
            monthlyBuckets[month].projected += entry.projected ?? 0;
          }
        } else if (monthlyRate) {
          const ms = mStart(month), me = mEnd(month);
          if ((!start || start <= me) && (!end || end >= ms)) {
            totalRevenue += monthlyRate;
            monthlyBuckets[month].projected += monthlyRate;
            // Auto-distributed months also count for YTD if past
            if (isYTD(month)) actualsYTD += monthlyRate;
          }
        }
      }

      const projTotal = totalRevenue - before;
      if (projTotal) {
        byCustomer.set(p.customer_name, (byCustomer.get(p.customer_name) || 0) + projTotal);
        const t = p.revenue_type ?? null;
        byType.set(t, (byType.get(t) || 0) + projTotal);
      }
    }
    const revByCustomer = [...byCustomer].map(([customer, total]) => ({ customer, total })).sort((a, b) => b.total - a.total);
    const revByType     = [...byType].map(([revenue_type, total]) => ({ revenue_type, total })).sort((a, b) => b.total - a.total);

    // Monthly revenue for chart (replaces the DB-only query)
    const monthlyRev = FY_MONTHS_LIST
      .filter(m => monthlyBuckets[m].actuals > 0 || monthlyBuckets[m].projected > 0)
      .map(m => ({
        month:   m,
        fy_year: calYear(m),
        actuals:   monthlyBuckets[m].actuals,
        projected: monthlyBuckets[m].projected,
      }));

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

    // (monthlyRev is now built in JS above, including auto-distributed projections)

    // (revByType / revByCustomer are built in JS above from the same per-project figures)

    // Active employees during FY
    const [empCount] = await pool.query(
      `SELECT COUNT(*) AS cnt FROM employees
       WHERE status = 'active'
         AND (join_date IS NULL OR join_date <= MAKEDATE(?, 1))
         AND (exit_date IS NULL OR exit_date > MAKEDATE(?, 1))`,
      [fyNext, fy]  // active at some point in the FY
    );

    // Summaries (totalRevenue + actualsYTD computed above with auto-distribution)
    const totalSalary    = salaryRows.reduce((s, r) => s + parseFloat(r.total_salary || 0), 0);
    const opexTotal      = expenseRows.filter(r => r.section === 'opex').reduce((s, r) => s + parseFloat(r.total || 0), 0);
    const capexTotal     = expenseRows.filter(r => r.section === 'capex').reduce((s, r) => s + parseFloat(r.total || 0), 0);
    const totalExpenses  = totalSalary + opexTotal + capexTotal;
    const netProfit      = totalRevenue - totalExpenses;

    // Project stats — also compute won TCV directly from projects table
    const [allProjects] = await pool.query('SELECT p.stage, p.tcv FROM projects p JOIN customers c ON c.id = p.customer_id');
    const customerCount = allProjects.filter(p => p.stage === 'won').length;
    const prospectCount = allProjects.filter(p => p.stage === 'prospect' || p.stage === 'strong_prospect').length;
    const wonCount      = allProjects.filter(p => p.stage === 'won').length;
    const wonTCV        = allProjects.filter(p => p.stage === 'won').reduce((s, p) => s + (parseFloat(p.tcv) || 0), 0);
    const pipelineTCV   = allProjects.filter(p => p.stage !== 'lost').reduce((s, p) => s + (parseFloat(p.tcv) || 0), 0);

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
        wonCount,
        wonTCV,
        pipelineTCV,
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

async function leadSources(req, res) {
  try {
    const [rows] = await pool.query(`
      SELECT
        COALESCE(NULLIF(c.deal_source, ''), p.deal_source, 'Unspecified') AS source,
        COUNT(*)                                AS total_count,
        SUM(p.stage = 'won')                    AS won_count,
        SUM(p.stage = 'lost')                   AS lost_count,
        SUM(p.stage IN ('prospect','strong_prospect')) AS prospect_count,
        ROUND(SUM(p.stage = 'won') / NULLIF(COUNT(*), 0) * 100, 1) AS win_ratio,
        COALESCE(SUM(CASE WHEN p.stage = 'won' THEN p.tcv ELSE 0 END), 0) AS won_revenue,
        COALESCE(SUM(p.tcv), 0)                 AS total_pipeline
      FROM projects p
      JOIN customers c ON c.id = p.customer_id
      GROUP BY COALESCE(NULLIF(c.deal_source, ''), p.deal_source, 'Unspecified')
      ORDER BY total_count DESC
    `);
    res.json(rows);
  } catch (err) {
    console.error('Lead sources error:', err);
    res.status(500).json({ error: 'Server error' });
  }
}

async function distribution(req, res) {
  try {
    // By distributor
    const [byDistributor] = await pool.query(`
      SELECT
        COALESCE(NULLIF(c.distributor, ''), p.distributor, 'None') AS name,
        COUNT(*)                        AS total_count,
        SUM(p.stage = 'won')            AS won_count,
        SUM(p.stage = 'lost')           AS lost_count,
        SUM(p.stage IN ('prospect','strong_prospect')) AS prospect_count,
        ROUND(SUM(p.stage = 'won') / NULLIF(COUNT(*), 0) * 100, 1) AS win_ratio,
        COALESCE(SUM(CASE WHEN p.stage = 'won'  THEN p.tcv ELSE 0 END), 0) AS won_tcv,
        COALESCE(SUM(CASE WHEN p.stage != 'lost' THEN p.tcv ELSE 0 END), 0) AS pipeline_tcv
      FROM projects p
      JOIN customers c ON c.id = p.customer_id
      GROUP BY COALESCE(NULLIF(c.distributor, ''), p.distributor, 'None')
      ORDER BY total_count DESC
    `);

    // By OEM / cloud provider
    const [byOEM] = await pool.query(`
      SELECT
        COALESCE(cloud_provider, 'Unspecified') AS name,
        COUNT(*)                                AS total_count,
        SUM(stage = 'won')                      AS won_count,
        SUM(stage = 'lost')                     AS lost_count,
        SUM(stage IN ('prospect','strong_prospect')) AS prospect_count,
        ROUND(SUM(stage = 'won') / NULLIF(COUNT(*), 0) * 100, 1) AS win_ratio,
        COALESCE(SUM(CASE WHEN stage = 'won'  THEN tcv ELSE 0 END), 0) AS won_tcv,
        COALESCE(SUM(CASE WHEN stage != 'lost' THEN tcv ELSE 0 END), 0) AS pipeline_tcv
      FROM projects p
      JOIN customers c ON c.id = p.customer_id
      GROUP BY COALESCE(cloud_provider, 'Unspecified')
      ORDER BY total_count DESC
    `);

    const coerce = rows => rows.map(r => ({
      name:          r.name,
      total_count:   Number(r.total_count)   || 0,
      won_count:     Number(r.won_count)     || 0,
      lost_count:    Number(r.lost_count)    || 0,
      prospect_count:Number(r.prospect_count)|| 0,
      win_ratio:     Number(r.win_ratio)     || 0,
      won_tcv:       Number(r.won_tcv)       || 0,
      pipeline_tcv:  Number(r.pipeline_tcv)  || 0,
    }));

    res.json({ byDistributor: coerce(byDistributor), byOEM: coerce(byOEM) });
  } catch (err) {
    console.error('Distribution error:', err);
    res.status(500).json({ error: 'Server error' });
  }
}

module.exports = { kpis, leadSources, distribution };
