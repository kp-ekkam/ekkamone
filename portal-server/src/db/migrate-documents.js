require('dotenv').config();
const pool = require('./pool');

async function run() {
  const conn = await pool.getConnection();
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');

    await conn.query(`
      CREATE TABLE IF NOT EXISTS proposals (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        project_id   INT NOT NULL,
        title        VARCHAR(255) NOT NULL,
        proposal_date DATE,
        amount       DECIMAL(15,2),
        currency     VARCHAR(10) NOT NULL DEFAULT 'INR',
        status       VARCHAR(30) NOT NULL DEFAULT 'draft',
        notes        TEXT,
        created_by   INT,
        created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id)  REFERENCES projects(id)  ON DELETE CASCADE,
        FOREIGN KEY (created_by)  REFERENCES users(id)     ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS sow_contracts (
        id             INT AUTO_INCREMENT PRIMARY KEY,
        project_id     INT NOT NULL,
        proposal_id    INT,
        title          VARCHAR(255) NOT NULL,
        contract_date  DATE,
        contract_value DECIMAL(15,2),
        currency       VARCHAR(10) NOT NULL DEFAULT 'INR',
        signed_date    DATE,
        status         VARCHAR(30) NOT NULL DEFAULT 'draft',
        notes          TEXT,
        created_by     INT,
        created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id)  REFERENCES projects(id)  ON DELETE CASCADE,
        FOREIGN KEY (proposal_id) REFERENCES proposals(id) ON DELETE SET NULL,
        FOREIGN KEY (created_by)  REFERENCES users(id)     ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS invoices (
        id             INT AUTO_INCREMENT PRIMARY KEY,
        project_id     INT NOT NULL,
        sow_id         INT,
        invoice_number VARCHAR(100),
        invoice_date   DATE,
        due_date       DATE,
        amount         DECIMAL(15,2) NOT NULL,
        currency       VARCHAR(10) NOT NULL DEFAULT 'INR',
        status         VARCHAR(30) NOT NULL DEFAULT 'draft',
        notes          TEXT,
        created_by     INT,
        created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id)  REFERENCES projects(id)      ON DELETE CASCADE,
        FOREIGN KEY (sow_id)      REFERENCES sow_contracts(id) ON DELETE SET NULL,
        FOREIGN KEY (created_by)  REFERENCES users(id)         ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS payments (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        invoice_id   INT NOT NULL,
        project_id   INT NOT NULL,
        payment_date DATE NOT NULL,
        amount       DECIMAL(15,2) NOT NULL,
        currency     VARCHAR(10) NOT NULL DEFAULT 'INR',
        reference    VARCHAR(255),
        mode         VARCHAR(50) DEFAULT 'bank_transfer',
        notes        TEXT,
        created_by   INT,
        created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (invoice_id)  REFERENCES invoices(id)  ON DELETE CASCADE,
        FOREIGN KEY (project_id)  REFERENCES projects(id)  ON DELETE CASCADE,
        FOREIGN KEY (created_by)  REFERENCES users(id)     ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    console.log('✅ Documents migration complete');
  } finally {
    conn.release();
    process.exit(0);
  }
}

run().catch(e => { console.error(e); process.exit(1); });
