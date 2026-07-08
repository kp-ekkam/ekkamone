require('dotenv').config();
const pool = require('./pool');

async function migrate() {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // ── Core user table (unchanged) ───────────────────────────────────────────
    await conn.query(`
      CREATE TABLE IF NOT EXISTS users (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        name          VARCHAR(120) NOT NULL,
        email         VARCHAR(255) NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        status        VARCHAR(20) NOT NULL DEFAULT 'active',
        created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // ── Lookup tables (user-configurable) ─────────────────────────────────────
    await conn.query(`
      CREATE TABLE IF NOT EXISTS revenue_types (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        name       VARCHAR(100) NOT NULL UNIQUE,
        sort_order INT NOT NULL DEFAULT 0
      )
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS project_types (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        name       VARCHAR(100) NOT NULL UNIQUE,
        sort_order INT NOT NULL DEFAULT 0
      )
    `);

    // ── Customer master ───────────────────────────────────────────────────────
    await conn.query(`
      CREATE TABLE IF NOT EXISTS customers (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        name          VARCHAR(200) NOT NULL,
        industry      VARCHAR(100),
        contact_name  VARCHAR(120),
        contact_email VARCHAR(255),
        contact_phone VARCHAR(50),
        notes         TEXT,
        status        VARCHAR(20) NOT NULL DEFAULT 'active',
        created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    // ── Project master (one customer → many projects) ─────────────────────────
    await conn.query(`
      CREATE TABLE IF NOT EXISTS projects (
        id               INT AUTO_INCREMENT PRIMARY KEY,
        customer_id      INT NOT NULL,
        name             VARCHAR(255) NOT NULL,
        revenue_type_id  INT,
        project_type_id  INT,
        stage            VARCHAR(20) NOT NULL DEFAULT 'prospect',
        tcv              DECIMAL(15,2),
        start_date       DATE,
        end_date         DATE,
        notes            TEXT,
        created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (customer_id)     REFERENCES customers(id) ON DELETE CASCADE,
        FOREIGN KEY (revenue_type_id) REFERENCES revenue_types(id) ON DELETE SET NULL,
        FOREIGN KEY (project_type_id) REFERENCES project_types(id) ON DELETE SET NULL
      )
    `);

    // ── Revenue entries (one row per project × month) ─────────────────────────
    await conn.query(`
      CREATE TABLE IF NOT EXISTS revenue_entries (
        id               INT AUTO_INCREMENT PRIMARY KEY,
        project_id       INT NOT NULL,
        month            TINYINT NOT NULL,
        fy_year          SMALLINT NOT NULL,
        actual_amount    DECIMAL(15,2),
        projected_amount DECIMAL(15,2),
        notes            TEXT,
        created_by       INT,
        created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_proj_month_fy (project_id, month, fy_year),
        FOREIGN KEY (project_id)  REFERENCES projects(id) ON DELETE CASCADE,
        FOREIGN KEY (created_by)  REFERENCES users(id) ON DELETE SET NULL
      )
    `);

    // ── Employee master ───────────────────────────────────────────────────────
    await conn.query(`
      CREATE TABLE IF NOT EXISTS employees (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        name        VARCHAR(200) NOT NULL,
        designation VARCHAR(100),
        role_type   VARCHAR(30) NOT NULL DEFAULT 'regular',
        annual_ctc  DECIMAL(15,2),
        join_date   DATE,
        exit_date   DATE,
        status      VARCHAR(20) NOT NULL DEFAULT 'active',
        sort_order  INT NOT NULL DEFAULT 0,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    // ── Employee salary entries (one per employee × month) ────────────────────
    await conn.query(`
      CREATE TABLE IF NOT EXISTS employee_salary_entries (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        employee_id INT NOT NULL,
        month       TINYINT NOT NULL,
        fy_year     SMALLINT NOT NULL,
        amount      DECIMAL(15,2) NOT NULL DEFAULT 0,
        UNIQUE KEY uq_emp_month_fy (employee_id, month, fy_year),
        FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
      )
    `);

    // ── Expense line items (non-salary OPEX + CAPEX rows) ────────────────────
    await conn.query(`
      CREATE TABLE IF NOT EXISTS expense_line_items (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        name         VARCHAR(255) NOT NULL,
        section      VARCHAR(20) NOT NULL DEFAULT 'opex',
        vendor_name  VARCHAR(255),
        notes        TEXT,
        sort_order   INT NOT NULL DEFAULT 0,
        is_active    TINYINT(1) NOT NULL DEFAULT 1,
        created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // ── Expense monthly entries (one per line item × month) ───────────────────
    await conn.query(`
      CREATE TABLE IF NOT EXISTS expense_entries (
        id              INT AUTO_INCREMENT PRIMARY KEY,
        line_item_id    INT NOT NULL,
        month           TINYINT NOT NULL,
        fy_year         SMALLINT NOT NULL,
        actual_amount   DECIMAL(15,2),
        budgeted_amount DECIMAL(15,2),
        UNIQUE KEY uq_li_month_fy (line_item_id, month, fy_year),
        FOREIGN KEY (line_item_id) REFERENCES expense_line_items(id) ON DELETE CASCADE
      )
    `);

    await conn.commit();
    console.log('✅ V2 migration completed successfully.');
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
