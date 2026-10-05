const pool = require('../db/pool');

async function getSettings(req, res) {
  try {
    const [rows] = await pool.query('SELECT `key`, `value` FROM settings');
    const out = {};
    rows.forEach(r => { out[r.key] = r.value; });
    res.json(out);
  } catch { res.status(500).json({ error: 'Server error' }); }
}

async function updateSettings(req, res) {
  const entries = Object.entries(req.body);
  if (!entries.length) return res.status(400).json({ error: 'No settings provided' });
  try {
    for (const [k, v] of entries) {
      await pool.query(
        `INSERT INTO settings (\`key\`, \`value\`) VALUES (?,?)
         ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`)`,
        [k, v ?? null]
      );
    }
    const [rows] = await pool.query('SELECT `key`, `value` FROM settings');
    const out = {};
    rows.forEach(r => { out[r.key] = r.value; });
    res.json(out);
  } catch { res.status(500).json({ error: 'Server error' }); }
}

module.exports = { getSettings, updateSettings };
