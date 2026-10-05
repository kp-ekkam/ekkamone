/**
 * Migration v6 — deal_sources and pipeline_stages lookup tables
 * Run: node src/db/migrate-v6.js
 */
require('dotenv').config();
const pool = require('./pool');

async function run() {
  const conn = await pool.getConnection();
  try {
    await conn.query(`
      CREATE TABLE IF NOT EXISTS deal_sources (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        name       VARCHAR(100) NOT NULL UNIQUE,
        sort_order INT NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // Seed default deal sources
    const defaults = ['Inside Sales', 'Referrals', 'Triangulation', 'Others'];
    for (let i = 0; i < defaults.length; i++) {
      await conn.query(
        'INSERT IGNORE INTO deal_sources (name, sort_order) VALUES (?, ?)',
        [defaults[i], i]
      );
    }
    console.log('deal_sources table ready');

    await conn.query(`
      CREATE TABLE IF NOT EXISTS pipeline_stages (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        name       VARCHAR(100) NOT NULL UNIQUE,
        sort_order INT NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const pipelineDefaults = ['Prospect', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'];
    for (let i = 0; i < pipelineDefaults.length; i++) {
      await conn.query(
        'INSERT IGNORE INTO pipeline_stages (name, sort_order) VALUES (?, ?)',
        [pipelineDefaults[i], i]
      );
    }
    console.log('pipeline_stages table ready');
    console.log('Migration v6 complete.');
  } catch (err) {
    console.error('Migration v6 failed:', err.message);
    throw err;
  } finally {
    conn.release();
    process.exit(0);
  }
}

run().catch(e => { console.error(e); process.exit(1); });
