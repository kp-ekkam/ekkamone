const pool = require('../db/pool');

const STAGE_ORDER = ['prospect','qualified','proposal','negotiation','won','lost'];
const STAGE_PROB  = { prospect:10, qualified:30, proposal:50, negotiation:80, won:100, lost:0 };

// GET /sales/pipeline  — all projects with sales fields + owner names
async function pipeline(req, res) {
  try {
    const [rows] = await pool.query(`
      SELECT p.*,
             c.name  AS customer_name,
             rt.name AS revenue_type,
             pt.name AS project_type,
             ow.name AS account_owner,
             sb.name AS sourced_by
      FROM projects p
      JOIN customers c          ON c.id  = p.customer_id
      LEFT JOIN revenue_types rt ON rt.id = p.revenue_type_id
      LEFT JOIN project_types pt ON pt.id = p.project_type_id
      LEFT JOIN employees ow     ON ow.id = p.account_owner_id
      LEFT JOIN employees sb     ON sb.id = p.sourced_by_id
      ORDER BY FIELD(p.pipeline_stage,'prospect','qualified','proposal','negotiation','won','lost'),
               c.name, p.name
    `);
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

// GET /sales/leaderboard?fy_year=2025
async function leaderboard(req, res) {
  const fy = parseInt(req.query.fy_year) || new Date().getFullYear();
  const fyNext = fy + 1;
  try {
    const [empRows] = await pool.query(`SELECT id, name FROM employees ORDER BY name`);

    // Revenue actuals credited to account owner
    const [revRows] = await pool.query(`
      SELECT p.account_owner_id,
             SUM(COALESCE(re.actual_amount,0))    AS actuals,
             SUM(COALESCE(re.projected_amount,0)) AS projected
      FROM revenue_entries re
      JOIN projects p ON p.id = re.project_id
      WHERE ((re.month BETWEEN 4 AND 12 AND re.fy_year = ?)
          OR (re.month BETWEEN 1  AND 3  AND re.fy_year = ?))
        AND p.account_owner_id IS NOT NULL
      GROUP BY p.account_owner_id
    `, [fy, fyNext]);

    // Deal stats per owner (all time, not FY-filtered)
    const [dealRows] = await pool.query(`
      SELECT account_owner_id,
             COUNT(*)                                         AS total_deals,
             SUM(COALESCE(tcv,0))                            AS total_tcv,
             SUM(pipeline_stage='won')                       AS won,
             SUM(pipeline_stage='lost')                      AS lost,
             SUM(pipeline_stage NOT IN ('won','lost'))       AS open_deals,
             SUM(CASE WHEN pipeline_stage NOT IN ('won','lost')
                      THEN COALESCE(tcv,0)*COALESCE(probability,10)/100
                      ELSE 0 END)                            AS weighted_pipeline
      FROM projects
      WHERE account_owner_id IS NOT NULL
      GROUP BY account_owner_id
    `);

    const revMap  = Object.fromEntries(revRows.map(r  => [r.account_owner_id,  r]));
    const dealMap = Object.fromEntries(dealRows.map(r => [r.account_owner_id, r]));

    const leaders = empRows
      .map(e => {
        const r = revMap[e.id]  || {};
        const d = dealMap[e.id] || {};
        const won  = parseInt(d.won  || 0);
        const lost = parseInt(d.lost || 0);
        return {
          employee_id:       e.id,
          name:              e.name,
          actuals:           parseFloat(r.actuals   || 0),
          projected:         parseFloat(r.projected || 0),
          total_tcv:         parseFloat(d.total_tcv || 0),
          total_deals:       parseInt(d.total_deals  || 0),
          won, lost,
          open_deals:        parseInt(d.open_deals  || 0),
          weighted_pipeline: parseFloat(d.weighted_pipeline || 0),
          win_rate:          (won + lost) > 0 ? Math.round((won / (won + lost)) * 100) : null,
        };
      })
      .filter(e => e.total_deals > 0 || e.actuals > 0)
      .sort((a, b) => b.actuals - a.actuals);

    res.json(leaders);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

// GET /sales/funnel  — stage counts + values
async function funnel(req, res) {
  try {
    const [rows] = await pool.query(`
      SELECT pipeline_stage,
             COUNT(*) AS deal_count,
             SUM(COALESCE(tcv,0)) AS total_tcv,
             SUM(COALESCE(tcv,0)*COALESCE(probability,10)/100) AS weighted_value,
             AVG(COALESCE(probability,10)) AS avg_probability
      FROM projects
      GROUP BY pipeline_stage
    `);

    // Ordered output, filling missing stages with zeros
    const map = Object.fromEntries(rows.map(r => [r.pipeline_stage, r]));
    const funnel = STAGE_ORDER.map(s => ({
      stage:          s,
      deal_count:     parseInt(map[s]?.deal_count   || 0),
      total_tcv:      parseFloat(map[s]?.total_tcv  || 0),
      weighted_value: parseFloat(map[s]?.weighted_value || 0),
      avg_probability: parseFloat(map[s]?.avg_probability || STAGE_PROB[s] || 0),
    }));

    // Source mix
    const [sourceRows] = await pool.query(`
      SELECT COALESCE(deal_source,'direct') AS source,
             COUNT(*) AS deals,
             SUM(COALESCE(tcv,0)) AS tcv
      FROM projects
      GROUP BY deal_source
    `);

    res.json({ funnel, sources: sourceRows });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

// PUT /sales/pipeline/:id  — update stage + log history
async function updateStage(req, res) {
  const { pipeline_stage, account_owner_id, sourced_by_id, deal_source,
          probability, close_date, lost_reason, tcv } = req.body;
  const projectId = req.params.id;
  const actorId   = req.user?.id || null;

  try {
    const [[prev]] = await pool.query('SELECT pipeline_stage FROM projects WHERE id=?', [projectId]);
    if (!prev) return res.status(404).json({ error: 'Not found' });

    await pool.query(`
      UPDATE projects SET
        pipeline_stage    = COALESCE(?, pipeline_stage),
        account_owner_id  = ?,
        sourced_by_id     = ?,
        deal_source       = ?,
        probability       = ?,
        close_date        = ?,
        lost_reason       = ?,
        tcv               = COALESCE(?, tcv),
        stage             = CASE COALESCE(?,pipeline_stage)
                              WHEN 'won' THEN 'customer'
                              ELSE 'prospect' END
      WHERE id = ?
    `, [pipeline_stage, account_owner_id||null, sourced_by_id||null, deal_source||null,
        probability??null, close_date||null, lost_reason||null, tcv||null,
        pipeline_stage, projectId]);

    if (pipeline_stage && pipeline_stage !== prev.pipeline_stage) {
      await pool.query(`
        INSERT INTO deal_stage_history (project_id, from_stage, to_stage, changed_by_id)
        VALUES (?,?,?,?)
      `, [projectId, prev.pipeline_stage, pipeline_stage, actorId]);
    }

    const [[row]] = await pool.query(`
      SELECT p.*, c.name AS customer_name, rt.name AS revenue_type, pt.name AS project_type,
             ow.name AS account_owner, sb.name AS sourced_by
      FROM projects p
      JOIN customers c ON c.id = p.customer_id
      LEFT JOIN revenue_types rt ON rt.id = p.revenue_type_id
      LEFT JOIN project_types pt ON pt.id = p.project_type_id
      LEFT JOIN employees ow     ON ow.id = p.account_owner_id
      LEFT JOIN employees sb     ON sb.id = p.sourced_by_id
      WHERE p.id = ?`, [projectId]);

    res.json(row);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
}

module.exports = { pipeline, leaderboard, funnel, updateStage };
