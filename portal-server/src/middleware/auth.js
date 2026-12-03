const jwt = require('jsonwebtoken');

function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorised — no token' });
  }
  const token = header.slice(7);
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Unauthorised — invalid or expired token' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Unauthorised' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden — insufficient role' });
    }
    next();
  };
}

// Permission-based check (queries DB; caches nothing — fast enough for API calls)
const pool = require('../db/pool');

function requirePermission(slug) {
  return async (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Unauthorised' });
    // Admin has every permission (same rule as the client's hasPermission)
    if (String(req.user.role).toLowerCase() === 'admin') return next();
    try {
      const [[row]] = await pool.query(
        'SELECT 1 FROM role_permissions WHERE role_name=? AND permission=? LIMIT 1',
        [req.user.role, slug]
      );
      if (!row) return res.status(403).json({ error: `Forbidden — requires permission: ${slug}` });
      next();
    } catch {
      res.status(500).json({ error: 'Auth check failed' });
    }
  };
}

module.exports = { authenticate, requireRole, requirePermission };
