require('dotenv').config();
const pool = require('./pool');

async function addColumnIfMissing(conn, table, column, definition) {
  const [rows] = await conn.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  if (rows.length === 0) {
    await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    console.log(`  + ${table}.${column}`);
  } else {
    console.log(`  ~ ${table}.${column} already exists`);
  }
}

async function run() {
  const conn = await pool.getConnection();
  try {
    console.log('Adding lead_gen_date to projects...');
    await addColumnIfMissing(conn, 'projects', 'lead_gen_date', 'DATE NULL');

    console.log('Migrating stage values: customer → won ...');
    const [r] = await conn.query(`UPDATE projects SET stage = 'won' WHERE stage = 'customer'`);
    console.log(`  updated ${r.affectedRows} rows`);

    // Also sync pipeline_stage for any rows where stage=won but pipeline_stage is not won
    await conn.query(`UPDATE projects SET pipeline_stage = 'won' WHERE stage = 'won' AND pipeline_stage NOT IN ('won','lost')`);
    await conn.query(`UPDATE projects SET pipeline_stage = 'lost' WHERE stage = 'lost'`);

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
