require('dotenv').config();
const pool = require('./pool');

// All permission slugs in the system
const ALL_PERMISSIONS = [
  { slug: 'view_dashboard',     label: 'View Dashboard' },
  { slug: 'view_revenue',       label: 'View Revenue' },
  { slug: 'edit_revenue',       label: 'Edit Revenue' },
  { slug: 'view_expenses',      label: 'View Expenses' },
  { slug: 'edit_expenses',      label: 'Edit Expenses' },
  { slug: 'view_pl',            label: 'View P&L' },
  { slug: 'view_reports',       label: 'View Reports' },
  { slug: 'view_sales',         label: 'View Sales Engine' },
  { slug: 'edit_sales',         label: 'Edit Sales / Pipeline' },
  { slug: 'view_customers',     label: 'View Customers' },
  { slug: 'edit_customers',     label: 'Edit Customers' },
  { slug: 'view_projects',      label: 'View Projects' },
  { slug: 'edit_projects',      label: 'Edit Projects' },
  { slug: 'view_documents',     label: 'View Project Documents' },
  { slug: 'edit_documents',     label: 'Edit Project Documents' },
  { slug: 'view_employees',     label: 'View Employees' },
  { slug: 'edit_employees',     label: 'Edit Employees' },
  { slug: 'view_employee_ctc',  label: 'View Employee CTC / Salary' },
  { slug: 'view_expense_masters', label: 'View Expense Masters' },
  { slug: 'edit_expense_masters', label: 'Edit Expense Masters' },
  { slug: 'data_import',        label: 'Data Import' },
  { slug: 'admin_users',        label: 'Manage Users' },
  { slug: 'admin_roles',        label: 'Manage Roles & Permissions' },
];

// Default permissions per built-in role
const ROLE_DEFAULTS = {
  admin:   ALL_PERMISSIONS.map(p => p.slug),
  finance: [
    'view_dashboard','view_revenue','edit_revenue','view_expenses','edit_expenses',
    'view_pl','view_reports','view_employees','view_employee_ctc',
    'view_expense_masters','edit_expense_masters','data_import',
    'view_customers','view_projects','view_documents',
  ],
  sales: [
    'view_dashboard','view_sales','edit_sales','view_customers','edit_customers',
    'view_projects','edit_projects','view_documents','edit_documents',
    'view_employees','view_reports',
  ],
  viewer: [
    'view_dashboard','view_reports','view_customers','view_projects','view_documents',
  ],
};

async function run() {
  const conn = await pool.getConnection();
  try {
    // Alter users.role to VARCHAR so custom roles fit
    await conn.query(`
      ALTER TABLE users
      MODIFY COLUMN role VARCHAR(50) NOT NULL DEFAULT 'viewer'
    `).catch(() => {});  // ignore if already varchar

    // Permissions catalogue
    await conn.query(`
      CREATE TABLE IF NOT EXISTS permissions (
        slug  VARCHAR(80) PRIMARY KEY,
        label VARCHAR(150) NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // Custom roles (admin-created; built-in roles are implicit)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS custom_roles (
        name        VARCHAR(50) PRIMARY KEY,
        description VARCHAR(255),
        created_by  INT,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // Role → permission mapping (works for both built-in and custom roles)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS role_permissions (
        role_name   VARCHAR(50) NOT NULL,
        permission  VARCHAR(80) NOT NULL,
        PRIMARY KEY (role_name, permission)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // Seed permissions catalogue
    for (const p of ALL_PERMISSIONS) {
      await conn.query(
        `INSERT INTO permissions (slug, label) VALUES (?,?) ON DUPLICATE KEY UPDATE label=VALUES(label)`,
        [p.slug, p.label]
      );
    }

    // Seed default role_permissions (only if not already set)
    for (const [role, perms] of Object.entries(ROLE_DEFAULTS)) {
      for (const perm of perms) {
        await conn.query(
          `INSERT IGNORE INTO role_permissions (role_name, permission) VALUES (?,?)`,
          [role, perm]
        );
      }
    }

    console.log('✅ RBAC v2 migration complete');
  } finally {
    conn.release();
    process.exit(0);
  }
}

run().catch(e => { console.error(e); process.exit(1); });
