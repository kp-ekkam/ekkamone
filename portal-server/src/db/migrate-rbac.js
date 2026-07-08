require('dotenv').config();
const pool = require('../db/pool');

async function addColumnIfMissing(conn, table, column, definition) {
  const [rows] = await conn.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  if (rows.length === 0) {
    await conn.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    console.log(`  + ${table}.${column}`);
  } else {
    console.log(`  ~ ${table}.${column} already exists`);
  }
}

async function run() {
  const conn = await pool.getConnection();
  try {
    console.log('Adding role column to users...');
    await addColumnIfMissing(
      conn, 'users', 'role',
      "ENUM('admin','finance','sales','viewer') NOT NULL DEFAULT 'viewer'"
    );

    // Make the first user (or user with id=1) an admin
    await conn.query(`UPDATE users SET role = 'admin' WHERE id = 1`);
    console.log('  Set user id=1 to admin');

    console.log('Migration complete.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    throw err;
  } finally {
    conn.release();
    process.exit(0);
  }
}

run();
