require('dotenv').config();
const pool = require('./pool');

async function migrate() {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    await conn.query(`
      CREATE TABLE IF NOT EXISTS users (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        name          VARCHAR(120) NOT NULL,
        email         VARCHAR(255) NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        status        VARCHAR(20) NOT NULL DEFAULT 'active',
        created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CHECK (status IN ('active','inactive'))
      )
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS prospects (
        id                  INT AUTO_INCREMENT PRIMARY KEY,
        company_name        VARCHAR(200) NOT NULL,
        contact_name        VARCHAR(120),
        contact_email       VARCHAR(255),
        contact_phone       VARCHAR(40),
        opportunity_title   VARCHAR(300) NOT NULL,
        opportunity_type    VARCHAR(80) NOT NULL,
        estimated_value     DECIMAL(15,2),
        expected_close_date DATE,
        stage               VARCHAR(40) NOT NULL DEFAULT 'Qualified Lead',
        source              VARCHAR(40),
        notes               TEXT,
        created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS clients (
        id                 INT AUTO_INCREMENT PRIMARY KEY,
        prospect_id        INT,
        company_name       VARCHAR(200) NOT NULL,
        contact_name       VARCHAR(120),
        contact_email      VARCHAR(255),
        contact_phone      VARCHAR(40),
        contract_start     DATE,
        contract_end       DATE,
        contract_value     DECIMAL(15,2),
        contract_type      VARCHAR(20),
        account_manager_id INT,
        status             VARCHAR(20) NOT NULL DEFAULT 'active',
        notes              TEXT,
        created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (prospect_id) REFERENCES prospects(id) ON DELETE SET NULL,
        FOREIGN KEY (account_manager_id) REFERENCES users(id) ON DELETE SET NULL
      )
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS revenue_entries (
        id               INT AUTO_INCREMENT PRIMARY KEY,
        category         VARCHAR(80) NOT NULL,
        client_id        INT,
        month            TINYINT NOT NULL,
        fy_year          SMALLINT NOT NULL,
        actual_amount    DECIMAL(15,2),
        projected_amount DECIMAL(15,2),
        currency         CHAR(3) NOT NULL DEFAULT 'INR',
        notes            TEXT,
        invoice_ref      VARCHAR(100),
        created_by       INT,
        created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL,
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
      )
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS expense_entries (
        id               INT AUTO_INCREMENT PRIMARY KEY,
        category         VARCHAR(80) NOT NULL,
        vendor_name      VARCHAR(200),
        month            TINYINT NOT NULL,
        fy_year          SMALLINT NOT NULL,
        actual_amount    DECIMAL(15,2),
        budgeted_amount  DECIMAL(15,2),
        expense_type     VARCHAR(20) NOT NULL DEFAULT 'one-time',
        currency         CHAR(3) NOT NULL DEFAULT 'INR',
        notes            TEXT,
        receipt_ref      VARCHAR(100),
        created_by       INT,
        created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
      )
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS capex_items (
        id                 INT AUTO_INCREMENT PRIMARY KEY,
        expense_entry_id   INT,
        asset_name         VARCHAR(200) NOT NULL,
        purchase_date      DATE,
        useful_life_months SMALLINT,
        FOREIGN KEY (expense_entry_id) REFERENCES expense_entries(id) ON DELETE CASCADE
      )
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS prospect_stage_history (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        prospect_id INT NOT NULL,
        from_stage  VARCHAR(40),
        to_stage    VARCHAR(40) NOT NULL,
        changed_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        changed_by  INT,
        FOREIGN KEY (prospect_id) REFERENCES prospects(id) ON DELETE CASCADE,
        FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL
      )
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS headcount (
        id      INT AUTO_INCREMENT PRIMARY KEY,
        month   TINYINT NOT NULL,
        fy_year SMALLINT NOT NULL,
        \`count\` SMALLINT NOT NULL DEFAULT 0,
        UNIQUE KEY uq_month_fy (month, fy_year)
      )
    `);

    await conn.commit();
    console.log('✅ Database migration completed successfully.');
  } catch (err) {
    await conn.rollback();
    console.error('❌ Migration failed:', err.message);
    process.exit(1);
  } finally {
    conn.release();
    await pool.end();
  }
}

migrate();
