import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { withSuperAdmin, withTenant } from '../db.js';
import { requireAuth, requireSuperAdmin } from '../auth.js';
import { PLAN_FEES_INR } from '../utils.js';

const router = Router();

router.use(requireAuth, requireSuperAdmin);

const createTenantSchema = z.object({
  name: z.string().min(2).max(160),
  code: z.string().min(2).max(16).regex(/^[A-Za-z0-9_-]+$/, 'Code must be alphanumeric'),
  subdomain: z.string().min(2).max(64).regex(/^[a-z0-9-]+$/, 'Subdomain must be lowercase letters, numbers, or hyphens'),
  board: z.string().min(2).max(40).default('CBSE'),
  city: z.string().max(80).default(''),
  state: z.string().max(80).default(''),
  contactEmail: z.string().email(),
  contactPhone: z.string().max(32).default(''),
  academicYear: z.string().min(4).max(20).default('2026-27'),
  plan: z.enum(['trial', 'starter', 'growth', 'enterprise']).default('trial'),
  accentColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#0F766E'),
  adminName: z.string().min(2).max(140),
  adminEmail: z.string().email(),
  adminPassword: z.string().min(6).max(100),
  seedDefaultClasses: z.boolean().default(true),
});

router.get('/overview', async (req, res, next) => {
  try {
    const data = await withSuperAdmin(async (client) => {
      const kpis = await client.query(`
        SELECT
          COUNT(*)::int AS total_tenants,
          COUNT(*) FILTER (WHERE status = 'active')::int AS active_tenants,
          COUNT(*) FILTER (WHERE status = 'trial')::int AS trial_tenants,
          COUNT(*) FILTER (WHERE status = 'suspended')::int AS suspended_tenants,
          COALESCE(SUM(monthly_fee_inr) FILTER (WHERE status = 'active'), 0)::numeric AS mrr_inr
        FROM tenants
      `);

      const studentCount = await client.query(`SELECT COUNT(*)::int AS count FROM students`);
      const teacherCount = await client.query(`SELECT COUNT(*)::int AS count FROM teachers`);
      const feeSummary = await client.query(`
        SELECT
          COALESCE(SUM(amount), 0)::numeric AS total_billed,
          COALESCE(SUM(paid_amount), 0)::numeric AS total_collected
        FROM fee_invoices
      `);

      const planBreakdown = await client.query(`
        SELECT plan, COUNT(*)::int AS count, COALESCE(SUM(monthly_fee_inr), 0)::numeric AS revenue
        FROM tenants
        GROUP BY plan
        ORDER BY count DESC
      `);

      const tenants = await client.query(`
        SELECT
          t.id, t.name, t.code, t.subdomain, t.board, t.city, t.state,
          t.contact_email, t.contact_phone, t.academic_year, t.plan,
          t.monthly_fee_inr, t.status, t.accent_color, t.created_at,
          (SELECT COUNT(*)::int FROM students s WHERE s.tenant_id = t.id) AS student_count,
          (SELECT COUNT(*)::int FROM teachers tc WHERE tc.tenant_id = t.id) AS teacher_count,
          (SELECT COUNT(*)::int FROM classes c WHERE c.tenant_id = t.id) AS class_count,
          (SELECT COALESCE(SUM(paid_amount), 0)::numeric FROM fee_invoices fi WHERE fi.tenant_id = t.id) AS fee_collected_inr,
          (SELECT u.email FROM users u WHERE u.tenant_id = t.id AND u.role = 'school_admin' LIMIT 1) AS admin_email
        FROM tenants t
        ORDER BY t.created_at DESC
      `);

      return {
        kpis: {
          ...kpis.rows[0],
          total_students: studentCount.rows[0].count,
          total_teachers: teacherCount.rows[0].count,
          total_fees_billed_inr: Number(feeSummary.rows[0].total_billed),
          total_fees_collected_inr: Number(feeSummary.rows[0].total_collected),
          mrr_inr: Number(kpis.rows[0].mrr_inr),
        },
        planBreakdown: planBreakdown.rows.map((r) => ({ ...r, revenue: Number(r.revenue) })),
        tenants: tenants.rows.map((t) => ({
          ...t,
          monthly_fee_inr: Number(t.monthly_fee_inr),
          fee_collected_inr: Number(t.fee_collected_inr),
        })),
      };
    });

    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.post('/tenants', async (req, res, next) => {
  try {
    const parsed = createTenantSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid school onboarding details.' });
    }
    const v = parsed.data;
    const status = v.plan === 'trial' ? 'trial' : 'active';
    const monthlyFee = PLAN_FEES_INR[v.plan] ?? 0;
    const passwordHash = await bcrypt.hash(v.adminPassword, 10);

    const created = await withSuperAdmin(async (client) => {
      const tenantRes = await client.query(
        `INSERT INTO tenants (name, code, subdomain, board, city, state, contact_email, contact_phone, academic_year, plan, monthly_fee_inr, status, accent_color)
         VALUES ($1, UPPER($2), LOWER($3), $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING *`,
        [v.name, v.code, v.subdomain, v.board, v.city, v.state, v.contactEmail, v.contactPhone, v.academicYear, v.plan, monthlyFee, status, v.accentColor]
      );
      const tenant = tenantRes.rows[0];

      await client.query(
        `INSERT INTO users (tenant_id, full_name, email, password_hash, role)
         VALUES ($1, $2, LOWER($3), $4, 'school_admin')`,
        [tenant.id, v.adminName, v.adminEmail, passwordHash]
      );

      if (v.seedDefaultClasses) {
        const defaults = [
          ['Grade 8', 'A', 'R-101'],
          ['Grade 9', 'A', 'R-102'],
          ['Grade 10', 'A', 'R-103'],
        ];
        for (const [name, section, room] of defaults) {
          await client.query(
            `INSERT INTO classes (tenant_id, name, section, academic_year, room_number, capacity)
             VALUES ($1, $2, $3, $4, $5, 40)`,
            [tenant.id, name, section, v.academicYear, room]
          );
        }
      }

      return tenant;
    });

    res.status(201).json({
      tenant: {
        ...created,
        monthly_fee_inr: Number(created.monthly_fee_inr),
      },
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'A school with that code, subdomain, or admin email already exists.' });
    }
    next(err);
  }
});

const updateTenantSchema = z.object({
  status: z.enum(['active', 'trial', 'suspended']).optional(),
  plan: z.enum(['trial', 'starter', 'growth', 'enterprise']).optional(),
});

router.patch('/tenants/:id', async (req, res, next) => {
  try {
    const parsed = updateTenantSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid update payload.' });
    }
    const { status, plan } = parsed.data;
    const updated = await withSuperAdmin(async (client) => {
      const curr = await client.query(`SELECT * FROM tenants WHERE id = $1`, [req.params.id]);
      if (!curr.rows[0]) return null;
      const nextPlan = plan ?? curr.rows[0].plan;
      const nextStatus = status ?? curr.rows[0].status;
      const nextFee = PLAN_FEES_INR[nextPlan] ?? Number(curr.rows[0].monthly_fee_inr);

      const res = await client.query(
        `UPDATE tenants
         SET status = $1, plan = $2, monthly_fee_inr = $3, updated_at = NOW()
         WHERE id = $4
         RETURNING *`,
        [nextStatus, nextPlan, nextFee, req.params.id]
      );
      return res.rows[0];
    });
    if (!updated) {
      return res.status(404).json({ error: 'School tenant not found.' });
    }
    res.json({ tenant: { ...updated, monthly_fee_inr: Number(updated.monthly_fee_inr) } });
  } catch (err) {
    next(err);
  }
});

// Live PostgreSQL Row-Level Security (RLS) Isolation Proof endpoint
router.get('/rls-proof', async (req, res, next) => {
  try {
    const tenantId = req.query.tenantId;
    const globalCounts = await withSuperAdmin(async (client) => {
      const roleRes = await client.query(`SELECT current_user, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`);
      const s = await client.query(`SELECT COUNT(*)::int AS count FROM students`);
      const t = await client.query(`SELECT COUNT(*)::int AS count FROM teachers`);
      const f = await client.query(`SELECT COUNT(*)::int AS count FROM fee_invoices`);
      const e = await client.query(`SELECT COUNT(*)::int AS count FROM exams`);
      return {
        dbRole: roleRes.rows[0],
        students: s.rows[0].count,
        teachers: t.rows[0].count,
        feeInvoices: f.rows[0].count,
        exams: e.rows[0].count,
      };
    });

    let scopedCounts = null;
    if (tenantId) {
      scopedCounts = await withTenant(String(tenantId), async (client) => {
        const ctx = await client.query(`SELECT current_setting('app.current_tenant_id', true) AS tenant_id, current_setting('app.is_super_admin', true) AS is_super_admin`);
        const s = await client.query(`SELECT COUNT(*)::int AS count FROM students`);
        const t = await client.query(`SELECT COUNT(*)::int AS count FROM teachers`);
        const f = await client.query(`SELECT COUNT(*)::int AS count FROM fee_invoices`);
        const e = await client.query(`SELECT COUNT(*)::int AS count FROM exams`);
        return {
          sessionContext: ctx.rows[0],
          students: s.rows[0].count,
          teachers: t.rows[0].count,
          feeInvoices: f.rows[0].count,
          exams: e.rows[0].count,
        };
      });
    }

    res.json({ globalCounts, scopedCounts });
  } catch (err) {
    next(err);
  }
});

export default router;
