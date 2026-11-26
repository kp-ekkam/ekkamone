/**
 * migrate-v9.js — add distributor to customers and backfill lead source / distributor from projects
 * Run: node src/db/migrate-v9.js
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
    if (await colExists(conn, 'customers', 'distributor')) {
      console.log('~ customers.distributor already exists');
    } else {
      await conn.query('ALTER TABLE customers ADD COLUMN distributor VARCHAR(30) NULL AFTER deal_source');
      console.log('+ customers.distributor added');
    }

    for (const col of ['deal_source', 'distributor']) {
      if (!(await colExists(conn, 'projects', col))) {
        console.log(`~ projects.${col} missing — skipping backfill`);
        continue;
      }
      const [r] = await conn.query(`
        UPDATE customers c
        JOIN (
          SELECT p.customer_id, p.${col} AS val
          FROM projects p
          JOIN (
            SELECT customer_id, MAX(id) AS max_id
            FROM projects WHERE ${col} IS NOT NULL AND ${col} <> ''
            GROUP BY customer_id
          ) latest ON latest.max_id = p.id
        ) src ON src.customer_id = c.id
        SET c.${col} = src.val
        WHERE c.${col} IS NULL OR c.${col} = ''
      `);
      console.log(`+ customers.${col} backfilled for ${r.affectedRows} customer(s)`);
    }

    console.log('\n✅ migrate-v9 complete.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    throw err;
  } finally {
    conn.release();
    process.exit(0);
  }
}

run().catch(e => { console.error(e); process.exit(1); });
