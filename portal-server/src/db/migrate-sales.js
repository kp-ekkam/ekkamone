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
  }
}

async function run() {
  const conn = await pool.getConnection();
  try {
    console.log('Adding sales fields to projects...');
    await addColumnIfMissing(conn, 'projects', 'pipeline_stage', "VARCHAR(30) NOT NULL DEFAULT 'prospect'");
    await addColumnIfMissing(conn, 'projects', 'account_owner_id', 'INT NULL');
    await addColumnIfMissing(conn, 'projects', 'sourced_by_id',    'INT NULL');
    await addColumnIfMissing(conn, 'projects', 'deal_source',      'VARCHAR(30) NULL');
    await addColumnIfMissing(conn, 'projects', 'probability',      'TINYINT NULL');
    await addColumnIfMissing(conn, 'projects', 'close_date',       'DATE NULL');
    await addColumnIfMissing(conn, 'projects', 'lost_reason',      'VARCHAR(50) NULL');

    // Back-fill pipeline_stage from existing stage column
    await conn.query(`
      UPDATE projects SET pipeline_stage =
        CASE stage WHEN 'customer' THEN 'won' ELSE 'prospect' END
      WHERE pipeline_stage = 'prospect'
    `);

    // Default probability
    await conn.query(`
      UPDATE projects SET probability =
        CASE pipeline_stage
          WHEN 'won'         THEN 100
          WHEN 'negotiation' THEN 80
          WHEN 'proposal'    THEN 50
          WHEN 'qualified'   THEN 30
          WHEN 'lost'        THEN 0
          ELSE 10
        END
      WHERE probability IS NULL
    `);

    console.log('Creating deal_stage_history...');
    await conn.query(`
      CREATE TABLE IF NOT EXISTS deal_stage_history (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        project_id    INT NOT NULL,
        from_stage    VARCHAR(30),
        to_stage      VARCHAR(30) NOT NULL,
        changed_by_id INT NULL,
        changed_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        notes         TEXT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )
    `);

    console.log('Creating activity_log...');
    await conn.query(`
      CREATE TABLE IF NOT EXISTS activity_log (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        entity_type VARCHAR(30) NOT NULL,
        entity_id   INT NOT NULL,
        action      VARCHAR(60) NOT NULL,
        actor_id    INT NULL,
        meta        JSON NULL,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_entity (entity_type, entity_id),
        INDEX idx_created (created_at)
      )
    `);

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
