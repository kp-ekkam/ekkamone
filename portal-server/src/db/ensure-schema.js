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

    console.log(applied.length
      ? `Schema check: applied ${applied.join(', ')}`
      : 'Schema check: up to date');
  } finally {
    conn.release();
  }
}

module.exports = { ensureSchema };
