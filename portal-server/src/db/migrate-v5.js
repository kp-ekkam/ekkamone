/**
 * Migration v5 — cloud_accounts table for S3 / Azure credential storage
 * Run: node src/db/migrate-v5.js
 */
require('dotenv').config();
const pool = require('./pool');

async function run() {
  const conn = await pool.getConnection();
  try {
    await conn.query(`
      CREATE TABLE IF NOT EXISTS cloud_accounts (
        id               INT AUTO_INCREMENT PRIMARY KEY,
        name             VARCHAR(100)  NOT NULL,
        provider         ENUM('s3','azure') NOT NULL,
        -- S3 fields
        s3_bucket        VARCHAR(150)  NULL,
        s3_region        VARCHAR(50)   NULL,
        s3_access_key_id VARCHAR(200)  NULL,
        s3_secret_key    TEXT          NULL,
        -- Azure fields
        az_connection_string TEXT      NULL,
        az_container     VARCHAR(150)  NULL,
        -- active flag
        is_active        TINYINT(1)    NOT NULL DEFAULT 0,
        created_at       TIMESTAMP     DEFAULT CURRENT_TIMESTAMP,
        updated_at       TIMESTAMP     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('cloud_accounts table ready');
    console.log('Migration v5 complete.');
  } catch (err) {
    console.error('Migration v5 failed:', err.message);
    throw err;
  } finally {
    conn.release();
    process.exit(0);
  }
}

run().catch(e => { console.error(e); process.exit(1); });
