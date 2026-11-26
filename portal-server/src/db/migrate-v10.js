/**
 * migrate-v10.js — add "Strong Prospect" project stage between Prospect and Won
 * Run: node src/db/migrate-v10.js
 */
require('dotenv').config();
const pool = require('./pool');

const STAGES = [
  { code: 'prospect',        label: 'Prospect',        sort_order: 1 },
  { code: 'strong_prospect', label: 'Strong Prospect', sort_order: 2 },
  { code: 'won',             label: 'Won',             sort_order: 3 },
  { code: 'lost',            label: 'Lost',            sort_order: 4 },
];

async function run() {
  const conn = await pool.getConnection();
  try {
    for (const s of STAGES) {
      await conn.query(
        `INSERT INTO project_stages (code, label, sort_order) VALUES (?,?,?)
         ON DUPLICATE KEY UPDATE label=VALUES(label), sort_order=VALUES(sort_order)`,
        [s.code, s.label, s.sort_order]
      );
      console.log(`  ✓ ${s.sort_order}. ${s.label}`);
    }
    console.log('\n✅ migrate-v10 complete.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    throw err;
  } finally {
    conn.release();
    process.exit(0);
  }
}

run().catch(e => { console.error(e); process.exit(1); });
