require('dotenv').config();
const pool = require('./pool');

async function migrate() {
  const conn = await pool.getConnection();
  try {
    const [[{ cnt }]] = await conn.query(`
      SELECT COUNT(*) AS cnt FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'projects' AND column_name = 'cloud_provider'
    `);
    if (cnt === 0) {
      await conn.query(`
        ALTER TABLE projects
          ADD COLUMN cloud_provider VARCHAR(30) NULL
            COMMENT 'AWS | Azure | GCP | Multi-Cloud'
            AFTER project_type_id
      `);
      console.log('✅  Added cloud_provider column to projects');
    } else {
      console.log('ℹ️   cloud_provider column already exists — skipping');
    }
    console.log('✅  Added cloud_provider column to projects');
  } catch (err) {
    console.error('❌  Migration failed:', err.message);
    process.exit(1);
  } finally {
    conn.release();
    await pool.end();
  }
}

migrate();
