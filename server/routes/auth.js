import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { withSuperAdmin } from '../db.js';
import { requireAuth, signToken } from '../auth.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post('/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide a valid email and password.' });
    }
    const { email, password } = parsed.data;

    const data = await withSuperAdmin(async (client) => {
      const userRes = await client.query(
        `SELECT u.id, u.tenant_id, u.full_name, u.email, u.password_hash, u.role, u.is_active,
                t.name AS tenant_name, t.code AS tenant_code, t.subdomain AS tenant_subdomain,
                t.board AS tenant_board, t.city AS tenant_city, t.state AS tenant_state,
                t.academic_year AS tenant_academic_year, t.plan AS tenant_plan,
                t.status AS tenant_status, t.accent_color AS tenant_accent_color
         FROM users u
         LEFT JOIN tenants t ON t.id = u.tenant_id
         WHERE LOWER(u.email) = LOWER($1)`,
        [email]
      );
      return userRes.rows[0] || null;
    });

    if (!data || !data.is_active) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    const match = await bcrypt.compare(password, data.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (data.tenant_id && data.tenant_status === 'suspended') {
      return res.status(403).json({ error: 'This school account is currently suspended. Contact the platform administrator.' });
    }

    const token = signToken({
      userId: data.id,
      email: data.email,
      fullName: data.full_name,
      role: data.role,
      tenantId: data.tenant_id || null,
    });

    const user = {
      id: data.id,
      fullName: data.full_name,
      email: data.email,
      role: data.role,
      tenantId: data.tenant_id,
    };

    const tenant = data.tenant_id
      ? {
          id: data.tenant_id,
          name: data.tenant_name,
          code: data.tenant_code,
          subdomain: data.tenant_subdomain,
          board: data.tenant_board,
          city: data.tenant_city,
          state: data.tenant_state,
          academicYear: data.tenant_academic_year,
          plan: data.tenant_plan,
          status: data.tenant_status,
          accentColor: data.tenant_accent_color,
        }
      : null;

    res.json({ token, user, tenant });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const row = await withSuperAdmin(async (client) => {
      const userRes = await client.query(
        `SELECT u.id, u.tenant_id, u.full_name, u.email, u.role,
                t.name AS tenant_name, t.code AS tenant_code, t.subdomain AS tenant_subdomain,
                t.board AS tenant_board, t.city AS tenant_city, t.state AS tenant_state,
                t.academic_year AS tenant_academic_year, t.plan AS tenant_plan,
                t.status AS tenant_status, t.accent_color AS tenant_accent_color
         FROM users u
         LEFT JOIN tenants t ON t.id = u.tenant_id
         WHERE u.id = $1`,
        [req.user.userId]
      );
      return userRes.rows[0] || null;
    });

    if (!row) {
      return res.status(401).json({ error: 'User not found' });
    }

    res.json({
      user: {
        id: row.id,
        fullName: row.full_name,
        email: row.email,
        role: row.role,
        tenantId: row.tenant_id,
      },
      tenant: row.tenant_id
        ? {
            id: row.tenant_id,
            name: row.tenant_name,
            code: row.tenant_code,
            subdomain: row.tenant_subdomain,
            board: row.tenant_board,
            city: row.tenant_city,
            state: row.tenant_state,
            academicYear: row.tenant_academic_year,
            plan: row.tenant_plan,
            status: row.tenant_status,
            accentColor: row.tenant_accent_color,
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
