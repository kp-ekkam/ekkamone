/**
 * Migration v4 — storage settings, document files, customer deal_source
 * Run: node src/db/migrate-v4.js
 */
require('dotenv').config();
const pool = require('./pool');

async function addColIfMissing(conn, table, column, definition) {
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
    // 1. settings table — generic key/value store for admin configuration
    await conn.query(`
      CREATE TABLE IF NOT EXISTS settings (
        \`key\`      VARCHAR(100) NOT NULL,
        \`value\`    TEXT         NULL,
        updated_at   TIMESTAMP    DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`key\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('settings table ready');

    // Seed default storage settings if not present
    const defaultSettings = [
      ['storage_provider', 'local'],
      ['s3_bucket', ''],
      ['s3_region', 'ap-south-1'],
      ['azure_container', ''],
      ['azure_account', ''],
    ];
    for (const [k, v] of defaultSettings) {
      await conn.query(
        `INSERT INTO settings (\`key\`, \`value\`) VALUES (?,?) ON DUPLICATE KEY UPDATE \`key\`=\`key\``,
        [k, v]
      );
    }
    console.log('  default settings seeded');

    // 2. document_files table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS document_files (
        id               INT AUTO_INCREMENT PRIMARY KEY,
        entity_type      ENUM('proposal','sow','invoice') NOT NULL,
        entity_id        INT NOT NULL,
        project_id       INT NOT NULL,
        original_name    VARCHAR(255) NOT NULL,
        storage_provider ENUM('local','s3','azure') NOT NULL DEFAULT 'local',
        storage_key      VARCHAR(500) NOT NULL,
        size             INT NOT NULL DEFAULT 0,
        mime_type        VARCHAR(100) NULL,
        uploaded_by      INT NULL,
        created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
        FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL,
        INDEX idx_entity (entity_type, entity_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('document_files table ready');

    // 3. deal_source on customers
    await addColIfMissing(conn, 'customers', 'deal_source', "VARCHAR(30) NULL COMMENT 'Source of Lead'");

    console.log('\nMigration v4 complete.');
  } catch (err) {
    console.error('Migration v4 failed:', err.message);
    throw err;
  } finally {
    conn.release();
    process.exit(0);
  }
}

run().catch(e => { console.error(e); process.exit(1); });
