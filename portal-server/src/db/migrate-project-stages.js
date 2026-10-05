require('dotenv').config();
const pool = require('./pool');

const STAGES = [
  { code: 'prospect', label: 'Prospect', sort_order: 1 },
  { code: 'won',      label: 'Won',      sort_order: 2 },
  { code: 'lost',     label: 'Lost',     sort_order: 3 },
];

async function run() {
  const conn = await pool.getConnection();
  try {
    console.log('Creating project_stages table...');
    await conn.query(`
      CREATE TABLE IF NOT EXISTS project_stages (
        code       VARCHAR(20) NOT NULL,
        label      VARCHAR(50) NOT NULL,
        sort_order INT NOT NULL DEFAULT 0,
        PRIMARY KEY (code)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    for (const s of STAGES) {
      await conn.query(
        `INSERT INTO project_stages (code, label, sort_order) VALUES (?,?,?)
         ON DUPLICATE KEY UPDATE label=VALUES(label), sort_order=VALUES(sort_order)`,
        [s.code, s.label, s.sort_order]
      );
      console.log(`  + ${s.code}`);
    }

    // Normalise any invalid stage values before adding FK
    const [fixed] = await conn.query(`
      UPDATE projects SET stage = 'prospect', pipeline_stage = 'prospect'
      WHERE stage NOT IN ('prospect','won','lost')
    `);
    if (fixed.affectedRows > 0) console.log(`  Normalised ${fixed.affectedRows} rows with unknown stage values`);

    // Get the collation of project_stages.code so projects.stage can match
    const [[colInfo]] = await conn.query(`
      SELECT CHARACTER_SET_NAME, COLLATION_NAME FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'project_stages' AND COLUMN_NAME = 'code'
    `);
    console.log(`  project_stages.code charset: ${colInfo.CHARACTER_SET_NAME} / ${colInfo.COLLATION_NAME}`);

    // Alter projects.stage to match the same charset/collation
    await conn.query(
      `ALTER TABLE projects MODIFY COLUMN \`stage\` VARCHAR(20) CHARACTER SET ${colInfo.CHARACTER_SET_NAME} COLLATE ${colInfo.COLLATION_NAME} NOT NULL DEFAULT 'prospect'`
    );
    console.log('  Aligned projects.stage collation');

    // Add FK constraint if not already present
    const [fks] = await conn.query(`
      SELECT CONSTRAINT_NAME FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'projects'
        AND COLUMN_NAME = 'stage' AND REFERENCED_TABLE_NAME = 'project_stages'
    `);
    if (fks.length === 0) {
      await conn.query(`
        ALTER TABLE projects
        ADD CONSTRAINT fk_projects_stage
        FOREIGN KEY (stage) REFERENCES project_stages(code)
      `);
      console.log('  Added FK: projects.stage → project_stages.code');
    } else {
      console.log('  FK already exists');
    }

    console.log('Migration complete.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    throw err;
  } finally {
    conn.release();
    process.exit(0);
  }
}

run().catch(e => { console.error(e); process.exit(1); });
