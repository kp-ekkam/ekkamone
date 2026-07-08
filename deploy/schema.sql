-- =============================================================================
-- EkkamOne Portal — Complete Database Schema
-- Idempotent: safe to run on a fresh DB or against an existing one.
-- MySQL 8.0+ / Amazon RDS MySQL 8.0
-- =============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ── Users ────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(120) NOT NULL,
  email         VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          ENUM('admin','finance','sales','viewer') NOT NULL DEFAULT 'viewer',
  status        VARCHAR(20) NOT NULL DEFAULT 'active',
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Add role column if upgrading from a schema that didn't have it
ALTER TABLE users
  MODIFY COLUMN role ENUM('admin','finance','sales','viewer') NOT NULL DEFAULT 'viewer';

-- ── Lookup tables ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS revenue_types (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  name       VARCHAR(100) NOT NULL UNIQUE,
  sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS project_types (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  name       VARCHAR(100) NOT NULL UNIQUE,
  sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Customers ─────────────────────────────────────────────────────────────────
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Employees ─────────────────────────────────────────────────────────────────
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Projects (includes sales pipeline fields) ─────────────────────────────────
CREATE TABLE IF NOT EXISTS projects (
  id               INT AUTO_INCREMENT PRIMARY KEY,
  customer_id      INT NOT NULL,
  name             VARCHAR(255) NOT NULL,
  revenue_type_id  INT,
  project_type_id  INT,
  stage            VARCHAR(20) NOT NULL DEFAULT 'prospect',
  pipeline_stage   VARCHAR(30) NOT NULL DEFAULT 'prospect',
  account_owner_id INT NULL,
  sourced_by_id    INT NULL,
  deal_source      VARCHAR(30) NULL,
  probability      TINYINT NULL,
  close_date       DATE NULL,
  lost_reason      VARCHAR(50) NULL,
  tcv              DECIMAL(15,2),
  start_date       DATE,
  end_date         DATE,
  notes            TEXT,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id)      REFERENCES customers(id) ON DELETE CASCADE,
  FOREIGN KEY (revenue_type_id)  REFERENCES revenue_types(id) ON DELETE SET NULL,
  FOREIGN KEY (project_type_id)  REFERENCES project_types(id) ON DELETE SET NULL,
  FOREIGN KEY (account_owner_id) REFERENCES employees(id) ON DELETE SET NULL,
  FOREIGN KEY (sourced_by_id)    REFERENCES employees(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Revenue entries (one per project × month) ─────────────────────────────────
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
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Employee salary entries (one per employee × month) ────────────────────────
CREATE TABLE IF NOT EXISTS employee_salary_entries (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  employee_id INT NOT NULL,
  month       TINYINT NOT NULL,
  fy_year     SMALLINT NOT NULL,
  amount      DECIMAL(15,2) NOT NULL DEFAULT 0,
  UNIQUE KEY uq_emp_month_fy (employee_id, month, fy_year),
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Expense line items (OPEX + CAPEX categories) ──────────────────────────────
CREATE TABLE IF NOT EXISTS expense_line_items (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(255) NOT NULL,
  section     VARCHAR(20) NOT NULL DEFAULT 'opex',
  vendor_name VARCHAR(255),
  notes       TEXT,
  sort_order  INT NOT NULL DEFAULT 0,
  is_active   TINYINT(1) NOT NULL DEFAULT 1,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Expense entries (one per line item × month) ───────────────────────────────
CREATE TABLE IF NOT EXISTS expense_entries (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  line_item_id    INT NOT NULL,
  month           TINYINT NOT NULL,
  fy_year         SMALLINT NOT NULL,
  actual_amount   DECIMAL(15,2),
  budgeted_amount DECIMAL(15,2),
  UNIQUE KEY uq_li_month_fy (line_item_id, month, fy_year),
  FOREIGN KEY (line_item_id) REFERENCES expense_line_items(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Deal stage history ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS deal_stage_history (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  project_id    INT NOT NULL,
  from_stage    VARCHAR(30),
  to_stage      VARCHAR(30) NOT NULL,
  changed_by_id INT NULL,
  changed_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  notes         TEXT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Activity log ──────────────────────────────────────────────────────────────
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
