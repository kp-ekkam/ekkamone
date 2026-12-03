/**
 * ensure-schema.js — idempotent schema guard, run on every server start.
 *
 * Re-applies migrate-v8 … v11 if a DB restore/import (e.g. from an older prod
 * dump) has dropped them. Each step checks first, so on an up-to-date DB this
 * is a handful of cheap INFORMATION_SCHEMA lookups and changes nothing.
 */
const pool = require('./pool');

async function colExists(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows.length > 0;
}

async function colType(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT COLUMN_TYPE AS t FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0]?.t ?? null;
}

const PROJECT_STAGES = [
  { code: 'prospect',        label: 'Prospect',        sort_order: 1 },
  { code: 'strong_prospect', label: 'Strong Prospect', sort_order: 2 },
  { code: 'won',             label: 'Won',             sort_order: 3 },
  { code: 'lost',            label: 'Lost',            sort_order: 4 },
];

async function tableExists(conn, table) {
  const [rows] = await conn.query(
    `SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`, [table]);
  return rows.length > 0;
}

const BILLING_PERMISSIONS = [
  { slug: 'view_billing', label: 'View POs & Invoices', roles: ['admin', 'finance', 'sales'] },
  { slug: 'edit_billing', label: 'Edit POs & Invoices', roles: ['admin', 'finance'] },
];

async function ensureBilling(conn) {
  const applied = [];

  // Old project-level invoices/payments (no customer_id) are replaced — but only if empty.
  if (await tableExists(conn, 'invoices') && !(await colExists(conn, 'invoices', 'customer_id'))) {
    const [[{ n: invN }]] = await conn.query('SELECT COUNT(*) n FROM invoices');
    const [[{ n: payN }]] = (await tableExists(conn, 'payments'))
      ? await conn.query('SELECT COUNT(*) n FROM payments') : [[{ n: 0 }]];
    if (invN > 0 || payN > 0) {
      console.warn(`Schema check: old invoices/payments tables hold data (${invN} invoices, ${payN} payments) — billing tables NOT rebuilt. Move that data first.`);
      return applied;
    }
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    await conn.query('DROP TABLE IF EXISTS payments');
    await conn.query('DROP TABLE IF EXISTS invoices');
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    applied.push('dropped empty legacy invoices/payments');
  }

  const creates = {
    customer_pos: `
      CREATE TABLE customer_pos (
        id                 INT AUTO_INCREMENT PRIMARY KEY,
        customer_id        INT NOT NULL,
        po_number          VARCHAR(100) NOT NULL,
        commitment_type    ENUM('po','sow','email','contract') NOT NULL DEFAULT 'po',
        po_date            DATE NULL,
        valid_from         DATE NULL,
        valid_to           DATE NULL,
        currency           VARCHAR(3) NOT NULL DEFAULT 'INR',
        exchange_rate      DECIMAL(12,4) NOT NULL DEFAULT 1,
        payment_terms_days INT NOT NULL DEFAULT 30,
        status             ENUM('active','closed','cancelled') NOT NULL DEFAULT 'active',
        notes              TEXT NULL,
        created_by         INT NULL,
        created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (customer_id) REFERENCES customers(id),
        FOREIGN KEY (created_by)  REFERENCES users(id) ON DELETE SET NULL,
        INDEX idx_po_customer (customer_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    customer_po_lines: `
      CREATE TABLE customer_po_lines (
        id                INT AUTO_INCREMENT PRIMARY KEY,
        po_id             INT NOT NULL,
        project_id        INT NULL,
        line_type         ENUM('services','cloud','license') NOT NULL DEFAULT 'services',
        description       VARCHAR(255) NULL,
        committed_amount  DECIMAL(15,2) NULL COMMENT 'pre-tax, PO currency; NULL = open-ended',
        product           VARCHAR(100) NULL,
        quantity          DECIMAL(12,2) NULL,
        unit_price        DECIMAL(15,2) NULL,
        billing_frequency ENUM('one_time','monthly','annual') NULL,
        term_months       INT NULL,
        start_date        DATE NULL,
        end_date          DATE NULL,
        sort_order        INT NOT NULL DEFAULT 0,
        FOREIGN KEY (po_id)      REFERENCES customer_pos(id) ON DELETE CASCADE,
        FOREIGN KEY (project_id) REFERENCES projects(id)     ON DELETE SET NULL,
        INDEX idx_pol_project (project_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    invoices: `
      CREATE TABLE invoices (
        id             INT AUTO_INCREMENT PRIMARY KEY,
        customer_id    INT NOT NULL,
        invoice_number VARCHAR(100) NOT NULL,
        invoice_date   DATE NOT NULL,
        due_date       DATE NULL,
        currency       VARCHAR(3) NOT NULL DEFAULT 'INR',
        exchange_rate  DECIMAL(12,4) NOT NULL DEFAULT 1,
        base_amount    DECIMAL(15,2) NOT NULL DEFAULT 0,
        gst_amount     DECIMAL(15,2) NOT NULL DEFAULT 0,
        total_amount   DECIMAL(15,2) NOT NULL DEFAULT 0,
        is_cancelled   TINYINT(1) NOT NULL DEFAULT 0,
        notes          TEXT NULL,
        created_by     INT NULL,
        created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (customer_id) REFERENCES customers(id),
        FOREIGN KEY (created_by)  REFERENCES users(id) ON DELETE SET NULL,
        INDEX idx_inv_customer (customer_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    invoice_lines: `
      CREATE TABLE invoice_lines (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        invoice_id  INT NOT NULL,
        po_line_id  INT NOT NULL,
        amount      DECIMAL(15,2) NOT NULL COMMENT 'pre-tax, invoice currency',
        FOREIGN KEY (invoice_id) REFERENCES invoices(id)          ON DELETE CASCADE,
        FOREIGN KEY (po_line_id) REFERENCES customer_po_lines(id),
        INDEX idx_il_line (po_line_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    payments: `
      CREATE TABLE payments (
        id              INT AUTO_INCREMENT PRIMARY KEY,
        invoice_id      INT NOT NULL,
        payment_date    DATE NOT NULL,
        amount_received DECIMAL(15,2) NOT NULL DEFAULT 0,
        tds_amount      DECIMAL(15,2) NOT NULL DEFAULT 0,
        mode            VARCHAR(30) NULL,
        reference       VARCHAR(255) NULL,
        notes           TEXT NULL,
        created_by      INT NULL,
        created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
        FOREIGN KEY (created_by) REFERENCES users(id)    ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  };
  for (const [table, sql] of Object.entries(creates)) {
    if (!(await tableExists(conn, table))) {
      await conn.query(sql);
      applied.push(`table ${table}`);
    }
  }

  // Old invoices.sow_id FK lived on the dropped table; the docs-panel summary no longer needs it.

  // document_files: allow 'po', and files not tied to a single project
  if (await tableExists(conn, 'document_files')) {
    const et = await colType(conn, 'document_files', 'entity_type');
    if (et && et.startsWith('enum') && !et.includes("'po'")) {
      await conn.query(`ALTER TABLE document_files MODIFY COLUMN entity_type ENUM('proposal','sow','invoice','po') NOT NULL`);
      applied.push("document_files.entity_type + 'po'");
    }
    const [[pc]] = await conn.query(
      `SELECT IS_NULLABLE AS n FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'document_files' AND COLUMN_NAME = 'project_id'`);
    if (pc && pc.n === 'NO') {
      await conn.query('ALTER TABLE document_files MODIFY COLUMN project_id INT NULL');
      applied.push('document_files.project_id nullable');
    }
  }

  // Permissions
  let permAdded = false;
  for (const p of BILLING_PERMISSIONS) {
    const [r] = await conn.query('INSERT IGNORE INTO permissions (slug, label) VALUES (?,?)', [p.slug, p.label]);
    if (r.affectedRows) permAdded = true;
    for (const role of p.roles) {
      // Only seed for a role the first time the permission appears, so admins can later revoke it.
      if (r.affectedRows) await conn.query('INSERT IGNORE INTO role_permissions (role_name, permission) VALUES (?,?)', [role, p.slug]);
    }
  }
  if (permAdded) applied.push('billing permissions');

  return applied;
}

async function ensureSchema() {
  const conn = await pool.getConnection();
  const applied = [];
  try {
    // v8 — employees.is_tbh
    if (!(await colExists(conn, 'employees', 'is_tbh'))) {
      await conn.query('ALTER TABLE employees ADD COLUMN is_tbh TINYINT(1) NOT NULL DEFAULT 0 AFTER status');
      applied.push('employees.is_tbh');
    }

    // v9 — customers.distributor (+ one-time backfill from latest project, only when newly added)
    if (!(await colExists(conn, 'customers', 'distributor'))) {
      await conn.query('ALTER TABLE customers ADD COLUMN distributor VARCHAR(30) NULL AFTER deal_source');
      for (const col of ['deal_source', 'distributor']) {
        if (!(await colExists(conn, 'projects', col))) continue;
        await conn.query(`
          UPDATE customers c
          JOIN (
            SELECT p.customer_id, p.${col} AS val
            FROM projects p
            JOIN (
              SELECT customer_id, MAX(id) AS max_id
              FROM projects WHERE ${col} IS NOT NULL AND ${col} <> ''
              GROUP BY customer_id
            ) latest ON latest.max_id = p.id
          ) src ON src.customer_id = c.id
          SET c.${col} = src.val
          WHERE c.${col} IS NULL OR c.${col} = ''
        `);
      }
      applied.push('customers.distributor (+backfill)');
    }

    // v10 — Strong Prospect stage + stage order
    const [stages] = await conn.query('SELECT code, label, sort_order FROM project_stages');
    const have = new Map(stages.map(s => [s.code, s]));
    const stagesOk = PROJECT_STAGES.every(s => {
      const h = have.get(s.code);
      return h && h.label === s.label && Number(h.sort_order) === s.sort_order;
    });
    if (!stagesOk) {
      for (const s of PROJECT_STAGES) {
        await conn.query(
          `INSERT INTO project_stages (code, label, sort_order) VALUES (?,?,?)
           ON DUPLICATE KEY UPDATE label=VALUES(label), sort_order=VALUES(sort_order)`,
          [s.code, s.label, s.sort_order]
        );
      }
      applied.push('project_stages (Strong Prospect)');
    }

    // v11 — POC incentive
    const ft = await colType(conn, 'projects', 'funding_tags');
    if (ft && !ft.includes("'POC'")) {
      await conn.query(`ALTER TABLE projects MODIFY COLUMN funding_tags SET('ECIF','Pre-Assessment','Post-Assessment','POC') NULL`);
      applied.push('projects.funding_tags (POC)');
    }

    // v12 — PO & invoice tracking (Billing)
    applied.push(...await ensureBilling(conn));

    console.log(applied.length
      ? `Schema check: applied ${applied.join(', ')}`
      : 'Schema check: up to date');
  } finally {
    conn.release();
  }
}

module.exports = { ensureSchema };
