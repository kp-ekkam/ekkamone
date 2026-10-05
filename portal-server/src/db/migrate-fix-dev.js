/**
 * migrate-fix-dev.js
 * Idempotent catch-up migration — adds everything that is missing from the
 * prod-snapshot schema to align with current code.
 *
 * Safe to run multiple times. Uses IF NOT EXISTS / column-existence checks.
 * Run: node src/db/migrate-fix-dev.js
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

async function addColIfMissing(conn, table, column, definition) {
  if (await colExists(conn, table, column)) {
    console.log(`  ~ ${table}.${column} already exists`);
  } else {
    await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    console.log(`  + ${table}.${column} added`);
  }
}

async function run() {
  const conn = await pool.getConnection();
  try {
    // ── 1. settings (key/value store) ─────────────────────────────────────
    await conn.query(`
      CREATE TABLE IF NOT EXISTS settings (
        \`key\`    VARCHAR(100) NOT NULL,
        \`value\`  TEXT         NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`key\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('✓ settings table ready');

    for (const [k, v] of [
      ['storage_provider', 'local'],
      ['s3_bucket', ''], ['s3_region', 'ap-south-1'],
      ['azure_container', ''], ['azure_account', ''],
    ]) {
      await conn.query(
        'INSERT INTO settings (`key`,`value`) VALUES (?,?) ON DUPLICATE KEY UPDATE `key`=`key`',
        [k, v]
      );
    }

    // ── 2. document_files ─────────────────────────────────────────────────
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
        FOREIGN KEY (project_id)  REFERENCES projects(id) ON DELETE CASCADE,
        FOREIGN KEY (uploaded_by) REFERENCES users(id)    ON DELETE SET NULL,
        INDEX idx_entity (entity_type, entity_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('✓ document_files table ready');

    // ── 3. cloud_accounts ─────────────────────────────────────────────────
    await conn.query(`
      CREATE TABLE IF NOT EXISTS cloud_accounts (
        id                   INT AUTO_INCREMENT PRIMARY KEY,
        name                 VARCHAR(100) NOT NULL,
        provider             ENUM('s3','azure') NOT NULL,
        s3_bucket            VARCHAR(150) NULL,
        s3_region            VARCHAR(50)  NULL,
        s3_access_key_id     VARCHAR(200) NULL,
        s3_secret_key        TEXT         NULL,
        az_connection_string TEXT         NULL,
        az_container         VARCHAR(150) NULL,
        is_active            TINYINT(1)   NOT NULL DEFAULT 0,
        created_at           TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at           TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('✓ cloud_accounts table ready');

    // ── 4. deal_sources ───────────────────────────────────────────────────
    await conn.query(`
      CREATE TABLE IF NOT EXISTS deal_sources (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        name       VARCHAR(100) NOT NULL UNIQUE,
        sort_order INT NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    for (const [i, name] of ['Inside Sales', 'Referrals', 'Triangulation', 'Others'].entries()) {
      await conn.query(
        'INSERT IGNORE INTO deal_sources (name, sort_order) VALUES (?, ?)',
        [name, i]
      );
    }
    console.log('✓ deal_sources table ready');

    // ── 5. customers.deal_source column ───────────────────────────────────
    await addColIfMissing(conn, 'customers', 'deal_source', "VARCHAR(30) NULL COMMENT 'Source of Lead'");

    // ── 6. projects.pipeline_stage — no longer written to, but leave it
    //       if it already exists; its presence is harmless.

    // ── 7. Verify project_stages has expected codes ────────────────────────
    const [stages] = await conn.query('SELECT code FROM project_stages');
    const codes = stages.map(s => s.code);
    const needed = [
      { code: 'prospect', label: 'Prospect', sort_order: 1 },
      { code: 'won',      label: 'Won',      sort_order: 2 },
      { code: 'lost',     label: 'Lost',     sort_order: 3 },
    ];
    for (const s of needed) {
      if (!codes.includes(s.code)) {
        await conn.query(
          'INSERT INTO project_stages (code, label, sort_order) VALUES (?,?,?)',
          [s.code, s.label, s.sort_order]
        );
        console.log(`  + project_stages: added '${s.code}'`);
      }
    }
    console.log('✓ project_stages verified');

    console.log('\n✅ migrate-fix-dev complete — schema is aligned with current code.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    throw err;
  } finally {
    conn.release();
    process.exit(0);
  }
}

run().catch(e => { console.error(e); process.exit(1); });
