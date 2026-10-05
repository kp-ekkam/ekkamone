/**
 * migrate-v7.js — add funding_tags (SET) and distributor (ENUM) to projects
 * Run: node src/db/migrate-v7.js
 */
require('dotenv').config();
const pool = require('./pool');

async function colExists(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows.length > 0;
}

async function run() {
  const conn = await pool.getConnection();
  try {
    if (await colExists(conn, 'projects', 'funding_tags')) {
      console.log('~ projects.funding_tags already exists');
    } else {
      await conn.query(`
        ALTER TABLE projects
        ADD COLUMN funding_tags SET('ECIF','Pre-Assessment','Post-Assessment') NULL
        AFTER cloud_provider
      `);
      console.log('+ projects.funding_tags added');
    }

    if (await colExists(conn, 'projects', 'distributor')) {
      console.log('~ projects.distributor already exists');
    } else {
      await conn.query(`
        ALTER TABLE projects
        ADD COLUMN distributor ENUM('Savex','Redington','Crayon') NULL
        AFTER funding_tags
      `);
      console.log('+ projects.distributor added');
    }

    console.log('\n✅ migrate-v7 complete.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    throw err;
  } finally {
    conn.release();
    process.exit(0);
  }
}

run().catch(e => { console.error(e); process.exit(1); });
