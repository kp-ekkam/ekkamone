const bcrypt = require('bcryptjs');
const pool = require('../db/pool');

const BUILTIN_ROLES = ['admin', 'finance', 'sales', 'viewer'];
const SELECT = 'id, name, email, role, status, created_at';

async function getValidRoles() {
  const [custom] = await pool.query('SELECT name FROM custom_roles');
  return [...BUILTIN_ROLES, ...custom.map(r => r.name)];
}

async function listUsers(req, res) {
  try {
    const [rows] = await pool.query(`SELECT ${SELECT} FROM users ORDER BY name`);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
}

async function createUser(req, res) {
  const { name, email, password, role = 'viewer' } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'name, email and password are required' });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters' });
  }
  // Only admins can create users
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const validRoles = await getValidRoles();
    if (!validRoles.includes(role)) {
      return res.status(400).json({ error: `role must be one of: ${validRoles.join(', ')}` });
    }
    const hash = await bcrypt.hash(password, 12);
    const [result] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      [name.trim(), email.toLowerCase().trim(), hash, role]
    );
    const [rows] = await pool.query(`SELECT ${SELECT} FROM users WHERE id = ?`, [result.insertId]);
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Email already exists' });
    res.status(500).json({ error: 'Server error' });
  }
}

async function updateUser(req, res) {
  const { id } = req.params;
  const { name, email, status, role } = req.body;

  // Only admins can change other users; anyone can update themselves (but not own role)
  const isSelf = req.user.id === parseInt(id);
  if (!isSelf && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }
  if (role && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Only admins can change roles' });
  }

  try {
    if (role) {
      const validRoles = await getValidRoles();
      if (!validRoles.includes(role)) {
        return res.status(400).json({ error: `role must be one of: ${validRoles.join(', ')}` });
      }
    }
    const [existing] = await pool.query('SELECT * FROM users WHERE id = ?', [id]);
    if (!existing[0]) return res.status(404).json({ error: 'User not found' });

    await pool.query(
      `UPDATE users SET
         name   = COALESCE(?, name),
         email  = COALESCE(?, email),
         status = COALESCE(?, status),
         role   = COALESCE(?, role)
       WHERE id = ?`,
      [name?.trim() || null, email?.toLowerCase().trim() || null, status || null, role || null, id]
    );
    const [rows] = await pool.query(`SELECT ${SELECT} FROM users WHERE id = ?`, [id]);
    res.json(rows[0]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Email already exists' });
    res.status(500).json({ error: 'Server error' });
  }
}

async function resetPassword(req, res) {
  const { id } = req.params;
  const { newPassword } = req.body;
  if (!newPassword || newPassword.length < 8) {
    return res.status(400).json({ error: 'newPassword must be at least 8 characters' });
  }
  if (req.user.role !== 'admin' && req.user.id !== parseInt(id)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const hash = await bcrypt.hash(newPassword, 12);
    const [result] = await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, id]);
    if (!result.affectedRows) return res.status(404).json({ error: 'User not found' });
    res.json({ message: 'Password reset successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
}

module.exports = { listUsers, createUser, updateUser, resetPassword };
