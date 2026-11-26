/**
 * migrate-v11.js — add "POC" to the projects.funding_tags (Incentive) SET
 * Run: node src/db/migrate-v11.js
 */
require('dotenv').config();
const pool = require('./pool');

async function run() {
  const conn = await pool.getConnection();
  try {
    await conn.query(`
      ALTER TABLE projects
      MODIFY COLUMN funding_tags SET('ECIF','Pre-Assessment','Post-Assessment','POC') NULL
    `);
    console.log('✓ projects.funding_tags now allows POC');
    console.log('\n✅ migrate-v11 complete.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    throw err;
  } finally {
    conn.release();
    process.exit(0);
  }
}

run().catch(e => { console.error(e); process.exit(1); });
