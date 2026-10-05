/**
 * migrate-delivery.js — delivery_tasks + delivery_updates tables + permissions
 * Run: node src/db/migrate-delivery.js
 */
require('dotenv').config();
const pool = require('./pool');

async function run() {
  const conn = await pool.getConnection();
  try {
    // ── delivery_tasks ──────────────────────────────────────────────────────
    await conn.query(`
      CREATE TABLE IF NOT EXISTS delivery_tasks (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        project_id   INT NOT NULL,
        title        VARCHAR(255) NOT NULL,
        description  TEXT,
        status       ENUM('todo','in_progress','review','blocked','done') NOT NULL DEFAULT 'todo',
        priority     ENUM('low','medium','high','critical') NOT NULL DEFAULT 'medium',
        assigned_to  INT NULL,
        eta_date     DATE NULL,
        sort_order   INT NOT NULL DEFAULT 0,
        created_by   INT NULL,
        created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id)  REFERENCES projects(id)   ON DELETE CASCADE,
        FOREIGN KEY (assigned_to) REFERENCES employees(id)  ON DELETE SET NULL,
        FOREIGN KEY (created_by)  REFERENCES users(id)      ON DELETE SET NULL,
        INDEX idx_project_status (project_id, status)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('✓ delivery_tasks table ready');

    // ── delivery_updates (daily activity log per task) ──────────────────────
    await conn.query(`
      CREATE TABLE IF NOT EXISTS delivery_updates (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        task_id    INT NOT NULL,
        note       TEXT NOT NULL,
        posted_by  INT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (task_id)   REFERENCES delivery_tasks(id) ON DELETE CASCADE,
        FOREIGN KEY (posted_by) REFERENCES users(id)          ON DELETE SET NULL,
        INDEX idx_task (task_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('✓ delivery_updates table ready');

    // ── permissions ─────────────────────────────────────────────────────────
    await conn.query(`INSERT IGNORE INTO permissions (slug, label) VALUES
      ('view_delivery', 'View Delivery Board'),
      ('edit_delivery', 'Edit Delivery Tasks & Updates')
    `);
    // Grant to admin by default
    await conn.query(`INSERT IGNORE INTO role_permissions (role_name, permission) VALUES
      ('admin', 'view_delivery'), ('admin', 'edit_delivery'),
      ('sales', 'view_delivery'), ('sales', 'edit_delivery')
    `);
    console.log('✓ delivery permissions seeded');

    console.log('\n✅ migrate-delivery complete.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    throw err;
  } finally {
    conn.release();
    process.exit(0);
  }
}

run().catch(e => { console.error(e); process.exit(1); });
