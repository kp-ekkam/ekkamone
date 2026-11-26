/**
 * migrate-v8.js — add is_tbh flag to employees (To Be Hired placeholder roles)
 * Run: node src/db/migrate-v8.js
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
    if (await colExists(conn, 'employees', 'is_tbh')) {
      console.log('~ employees.is_tbh already exists');
    } else {
      await conn.query(`
        ALTER TABLE employees
        ADD COLUMN is_tbh TINYINT(1) NOT NULL DEFAULT 0
        AFTER status
      `);
      console.log('+ employees.is_tbh added');
    }
    console.log('\n✅ migrate-v8 complete.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    throw err;
  } finally {
    conn.release();
    process.exit(0);
  }
}

run().catch(e => { console.error(e); process.exit(1); });
