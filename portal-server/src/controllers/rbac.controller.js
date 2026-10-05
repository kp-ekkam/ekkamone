const pool = require('../db/pool');

// GET /api/rbac/permissions — all available permission slugs
async function listPermissions(req, res) {
  const [rows] = await pool.query('SELECT slug, label FROM permissions ORDER BY slug');
  res.json(rows);
}

// GET /api/rbac/roles — all roles (built-in + custom) with their permissions
async function listRoles(req, res) {
  const BUILTIN = ['admin', 'finance', 'sales', 'viewer'];

  const [customRoles] = await pool.query(
    'SELECT name, description, created_at FROM custom_roles ORDER BY name'
  );
  const [rolePerms] = await pool.query(
    'SELECT role_name, permission FROM role_permissions ORDER BY role_name, permission'
  );

  const permMap = {};
  for (const rp of rolePerms) {
    if (!permMap[rp.role_name]) permMap[rp.role_name] = [];
    permMap[rp.role_name].push(rp.permission);
  }

  const builtinRoles = BUILTIN.map(name => ({
    name, description: null, is_builtin: true,
    permissions: permMap[name] || [],
  }));

  const customList = customRoles.map(r => ({
    ...r, is_builtin: false,
    permissions: permMap[r.name] || [],
  }));

  res.json([...builtinRoles, ...customList]);
}

// POST /api/rbac/roles — create custom role
async function createRole(req, res) {
  const BUILTIN = ['admin', 'finance', 'sales', 'viewer'];
  const { name, description, permissions = [] } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'name required' });
  const roleName = name.trim().toLowerCase().replace(/\s+/g, '_');
  if (BUILTIN.includes(roleName)) return res.status(400).json({ error: 'Cannot override built-in role name' });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      'INSERT INTO custom_roles (name, description, created_by) VALUES (?,?,?)',
      [roleName, description || null, req.user.id]
    );
    for (const perm of permissions) {
      await conn.query(
        'INSERT IGNORE INTO role_permissions (role_name, permission) VALUES (?,?)',
        [roleName, perm]
      );
    }
    await conn.commit();
    res.status(201).json({ name: roleName, description, is_builtin: false, permissions });
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'Role already exists' });
    throw err;
  } finally {
    conn.release();
  }
}

// PUT /api/rbac/roles/:name/permissions — replace all permissions for a role
async function setRolePermissions(req, res) {
  const { name } = req.params;
  const { permissions = [] } = req.body;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('DELETE FROM role_permissions WHERE role_name=?', [name]);
    for (const perm of permissions) {
      await conn.query(
        'INSERT IGNORE INTO role_permissions (role_name, permission) VALUES (?,?)',
        [name, perm]
      );
    }
    await conn.commit();
    res.json({ role: name, permissions });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// DELETE /api/rbac/roles/:name — delete custom role only
async function deleteRole(req, res) {
  const BUILTIN = ['admin', 'finance', 'sales', 'viewer'];
  const { name } = req.params;
  if (BUILTIN.includes(name)) return res.status(400).json({ error: 'Cannot delete built-in roles' });

  // Re-assign users of this role to viewer
  await pool.query("UPDATE users SET role='viewer' WHERE role=?", [name]);
  await pool.query('DELETE FROM role_permissions WHERE role_name=?', [name]);
  await pool.query('DELETE FROM custom_roles WHERE name=?', [name]);
  res.json({ ok: true });
}

// GET /api/rbac/my-permissions — permissions for the calling user's role
async function myPermissions(req, res) {
  // Always read role from DB so admin role changes take effect without re-login
  const [[user]] = await pool.query('SELECT role FROM users WHERE id=?', [req.user.id]);
  if (!user) return res.status(401).json({ error: 'User not found' });
  const [rows] = await pool.query(
    'SELECT permission FROM role_permissions WHERE role_name=?',
    [user.role]
  );
  res.json(rows.map(r => r.permission));
}

module.exports = { listPermissions, listRoles, createRole, setRolePermissions, deleteRole, myPermissions };
