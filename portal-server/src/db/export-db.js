/**
 * Export full database schema + data to a .sql file.
 * Usage:  node src/db/export-db.js
 * Output: exports/ekkamone_<YYYYMMDD_HHMMSS>.sql
 *
 * Produces a file that can be piped directly into mysql:
 *   mysql -u root -p ekkamone < exports/ekkamone_20260924_120000.sql
 */
require('dotenv').config();
const pool = require('./pool');
const fs   = require('fs');
const path = require('path');

// ── helpers ──────────────────────────────────────────────────────────────────

function escape(val) {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number')           return String(val);
  if (typeof val === 'boolean')          return val ? '1' : '0';
  if (val instanceof Date)               return `'${val.toISOString().slice(0, 19).replace('T', ' ')}'`;
  // Buffer (BLOB / BIT columns)
  if (Buffer.isBuffer(val))              return `0x${val.toString('hex')}`;
  // String — escape backslash, single-quote, NUL, newline, carriage-return, ctrl-Z
  return "'" + String(val)
    .replace(/\\/g,  '\\\\')
    .replace(/'/g,   "\\'")
    .replace(/\0/g,  '\\0')
    .replace(/\n/g,  '\\n')
    .replace(/\r/g,  '\\r')
    .replace(/\x1a/g,'\\Z')
    + "'";
}

function pad2(n) { return String(n).padStart(2, '0'); }

function timestamp() {
  const d = new Date();
  return `${d.getFullYear()}${pad2(d.getMonth()+1)}${pad2(d.getDate())}_` +
         `${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
}

// ── main ─────────────────────────────────────────────────────────────────────

async function run() {
  const conn = await pool.getConnection();
  const lines = [];

  const push  = (...args) => args.forEach(l => lines.push(l));
  const blank = ()        => lines.push('');

  try {
    // DB name
    const [[{ db }]] = await conn.query('SELECT DATABASE() AS db');
    console.log(`Exporting database: ${db}`);

    push(
      `-- ============================================================`,
      `-- EkkamOne database export`,
      `-- Database : ${db}`,
      `-- Exported : ${new Date().toISOString()}`,
      `-- ============================================================`,
      '',
      `SET FOREIGN_KEY_CHECKS = 0;`,
      `SET SQL_MODE = 'NO_AUTO_VALUE_ON_ZERO';`,
      `SET NAMES utf8mb4;`,
      '',
    );

    // List all tables in creation order
    const [tableRows] = await conn.query(
      `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'
       ORDER BY TABLE_NAME`
    );
    const tables = tableRows.map(r => r.TABLE_NAME);
    console.log(`Found ${tables.length} tables: ${tables.join(', ')}`);

    for (const table of tables) {
      console.log(`  Exporting ${table}…`);

      // ── schema ──
      push(
        `-- ------------------------------------------------------------`,
        `-- Table: ${table}`,
        `-- ------------------------------------------------------------`,
        `DROP TABLE IF EXISTS \`${table}\`;`,
      );

      const [[{ 'Create Table': createSql }]] = await conn.query(`SHOW CREATE TABLE \`${table}\``);
      push(createSql + ';');
      blank();

      // ── data ──
      const [rows] = await conn.query(`SELECT * FROM \`${table}\``);
      if (rows.length === 0) {
        push(`-- (no rows)`);
        blank();
        continue;
      }

      const cols = Object.keys(rows[0]).map(c => `\`${c}\``).join(', ');

      // Batch inserts in groups of 500 to keep the file manageable
      const BATCH = 500;
      for (let i = 0; i < rows.length; i += BATCH) {
        const batch = rows.slice(i, i + BATCH);
        const values = batch
          .map(row => '(' + Object.values(row).map(escape).join(', ') + ')')
          .join(',\n  ');
        push(`INSERT INTO \`${table}\` (${cols}) VALUES`);
        push(`  ${values};`);
      }
      blank();
    }

    push(
      `SET FOREIGN_KEY_CHECKS = 1;`,
      `-- Export complete`,
    );

    // Write file
    const outDir = path.join(__dirname, '..', '..', '..', 'exports');
    if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

    const filename = path.join(outDir, `${db}_${timestamp()}.sql`);
    fs.writeFileSync(filename, lines.join('\n'), 'utf8');

    const sizeKB = Math.round(fs.statSync(filename).size / 1024);
    console.log(`\nExport complete: ${filename} (${sizeKB} KB)`);

  } finally {
    conn.release();
    process.exit(0);
  }
}

run().catch(err => { console.error('Export failed:', err); process.exit(1); });
