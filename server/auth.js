import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'cloudbase-school-erp-poc-dev-secret-change-in-prod';

export function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '12h' });
}

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function requireSuperAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'super_admin') {
    return res.status(403).json({ error: 'Super Admin access required' });
  }
  next();
}

/**
 * Requires an active tenant context (either a school user's own tenant_id
 * or a Super Admin impersonating a specific tenant via x-tenant-id or token).
 */
export function requireTenantContext(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  if (req.user.tenantId) {
    req.tenantId = req.user.tenantId;
    return next();
  }
  const headerTenant = req.headers['x-tenant-id'];
  if (req.user.role === 'super_admin' && headerTenant) {
    req.tenantId = headerTenant;
    return next();
  }
  return res.status(400).json({ error: 'No school tenant selected. Please select or enter a school workspace.' });
}
