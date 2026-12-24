import { Router } from 'express';
import { z } from 'zod';
import { withTenant, withSuperAdmin } from '../db.js';
import { requireAuth, requireTenantContext } from '../auth.js';
import { computeGrade, computeInvoiceStatus } from '../utils.js';

const router = Router();

router.use(requireAuth, requireTenantContext);

// Active school metadata
router.get('/tenant-info', async (req, res, next) => {
  try {
    const tenant = await withSuperAdmin(async (client) => {
      const r = await client.query(
        `SELECT id, name, code, subdomain, board, city, state, academic_year, plan, status, accent_color, contact_email, contact_phone
         FROM tenants WHERE id = $1`,
        [req.tenantId]
      );
      return r.rows[0] || null;
    });
    if (!tenant) return res.status(404).json({ error: 'Tenant not found' });

    const rlsContext = await withTenant(req.tenantId, async (client) => {
      const r = await client.query(
        `SELECT current_user AS db_role, current_setting('app.current_tenant_id', true) AS tenant_id, current_setting('app.is_super_admin', true) AS is_super_admin`
      );
      return r.rows[0];
    });

    res.json({
      tenant: {
        id: tenant.id,
        name: tenant.name,
        code: tenant.code,
        subdomain: tenant.subdomain,
        board: tenant.board,
        city: tenant.city,
        state: tenant.state,
        academicYear: tenant.academic_year,
        plan: tenant.plan,
        status: tenant.status,
        accentColor: tenant.accent_color,
        contactEmail: tenant.contact_email,
        contactPhone: tenant.contact_phone,
      },
      rlsContext,
    });
  } catch (err) {
    next(err);
  }
});

// ========================
// 1. DASHBOARD
// ========================
router.get('/dashboard', async (req, res, next) => {
  try {
    const data = await withTenant(req.tenantId, async (client) => {
      const counts = await client.query(`
        SELECT
          (SELECT COUNT(*)::int FROM students WHERE status = 'active') AS active_students,
          (SELECT COUNT(*)::int FROM teachers WHERE status = 'active') AS active_teachers,
          (SELECT COUNT(*)::int FROM classes) AS total_classes,
          (SELECT COUNT(*)::int FROM exams WHERE exam_date >= CURRENT_DATE) AS upcoming_exams
      `);

      const fees = await client.query(`
        SELECT
          COALESCE(SUM(amount), 0)::numeric AS total_billed,
          COALESCE(SUM(paid_amount), 0)::numeric AS total_collected,
          COALESCE(SUM(amount - paid_amount), 0)::numeric AS total_pending,
          COUNT(*) FILTER (WHERE status = 'paid')::int AS paid_count,
          COUNT(*) FILTER (WHERE status = 'partial')::int AS partial_count,
          COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_count,
          COUNT(*) FILTER (WHERE status = 'overdue')::int AS overdue_count
        FROM fee_invoices
      `);

      const latestDateRes = await client.query(`SELECT MAX(attendance_date) AS latest_date FROM attendance`);
      const latestDate = latestDateRes.rows[0]?.latest_date;
      let todayAttendance = { present: 0, absent: 0, late: 0, excused: 0, total: 0, rate: 0, date: null };
      if (latestDate) {
        const td = await client.query(
          `SELECT
             COUNT(*) FILTER (WHERE status = 'present')::int AS present,
             COUNT(*) FILTER (WHERE status = 'absent')::int AS absent,
             COUNT(*) FILTER (WHERE status = 'late')::int AS late,
             COUNT(*) FILTER (WHERE status = 'excused')::int AS excused,
             COUNT(*)::int AS total
           FROM attendance WHERE attendance_date = $1`,
          [latestDate]
        );
        const r = td.rows[0];
        todayAttendance = {
          ...r,
          date: latestDate instanceof Date ? latestDate.toISOString().slice(0, 10) : String(latestDate).slice(0, 10),
          rate: r.total > 0 ? Math.round(((r.present + r.late) / r.total) * 100) : 0,
        };
      }

      const attendanceTrend = await client.query(`
        SELECT
          TO_CHAR(attendance_date, 'DD Mon') AS label,
          attendance_date::text AS date,
          COUNT(*) FILTER (WHERE status = 'present')::int AS present,
          COUNT(*) FILTER (WHERE status = 'late')::int AS late,
          COUNT(*) FILTER (WHERE status = 'absent')::int AS absent,
          COUNT(*) FILTER (WHERE status = 'excused')::int AS excused,
          COUNT(*)::int AS total
        FROM attendance
        GROUP BY attendance_date
        ORDER BY attendance_date DESC
        LIMIT 7
      `);

      const recentPayments = await client.query(`
        SELECT p.id, p.receipt_no, p.amount, p.payment_mode, p.paid_at,
               s.full_name AS student_name, s.admission_no, fi.title AS invoice_title
        FROM fee_payments p
        JOIN students s ON s.id = p.student_id
        JOIN fee_invoices fi ON fi.id = p.invoice_id
        ORDER BY p.paid_at DESC
        LIMIT 5
      `);

      const examsList = await client.query(`
        SELECT e.id, e.name, e.term, e.subject, e.exam_date::text AS exam_date, e.max_marks,
               c.name || ' - ' || c.section AS class_name,
               (SELECT COUNT(*)::int FROM exam_grades g WHERE g.exam_id = e.id) AS graded_count
        FROM exams e
        JOIN classes c ON c.id = e.class_id
        ORDER BY e.exam_date DESC
        LIMIT 5
      `);

      return {
        kpis: {
          ...counts.rows[0],
          total_billed: Number(fees.rows[0].total_billed),
          total_collected: Number(fees.rows[0].total_collected),
          total_pending: Number(fees.rows[0].total_pending),
          paid_count: fees.rows[0].paid_count,
          partial_count: fees.rows[0].partial_count,
          pending_count: fees.rows[0].pending_count,
          overdue_count: fees.rows[0].overdue_count,
          attendance: todayAttendance,
        },
        attendanceTrend: attendanceTrend.rows.reverse(),
        feeBreakdown: [
          { name: 'Paid', count: fees.rows[0].paid_count, color: '#0F766E' },
          { name: 'Partial', count: fees.rows[0].partial_count, color: '#D97706' },
          { name: 'Pending', count: fees.rows[0].pending_count, color: '#2563EB' },
          { name: 'Overdue', count: fees.rows[0].overdue_count, color: '#DC2626' },
        ].filter((b) => b.count > 0),
        recentPayments: recentPayments.rows.map((p) => ({ ...p, amount: Number(p.amount) })),
        recentExams: examsList.rows.map((e) => ({ ...e, max_marks: Number(e.max_marks) })),
      };
    });

    res.json(data);
  } catch (err) {
    next(err);
  }
});

// ========================
// 2. CLASSES
// ========================
router.get('/classes', async (req, res, next) => {
  try {
    const rows = await withTenant(req.tenantId, async (client) => {
      const r = await client.query(`
        SELECT c.id, c.name, c.section, c.academic_year, c.room_number, c.capacity,
               c.class_teacher_id, t.full_name AS class_teacher_name,
               (SELECT COUNT(*)::int FROM students s WHERE s.class_id = c.id AND s.status = 'active') AS student_count
        FROM classes c
        LEFT JOIN teachers t ON t.id = c.class_teacher_id
        ORDER BY c.name, c.section
      `);
      return r.rows;
    });
    res.json({ classes: rows });
  } catch (err) {
    next(err);
  }
});

const classSchema = z.object({
  name: z.string().min(1).max(64),
  section: z.string().min(1).max(16).default('A'),
  roomNumber: z.string().max(32).default(''),
  capacity: z.coerce.number().int().min(1).max(200).default(40),
  classTeacherId: z.string().uuid().optional().nullable(),
});

router.post('/classes', async (req, res, next) => {
  try {
    const parsed = classSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid class data' });
    const v = parsed.data;
    const row = await withTenant(req.tenantId, async (client) => {
      const r = await client.query(
        `INSERT INTO classes (tenant_id, name, section, room_number, capacity, class_teacher_id)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [req.tenantId, v.name, v.section, v.roomNumber, v.capacity, v.classTeacherId || null]
      );
      return r.rows[0];
    });
    res.status(201).json({ class: row });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'This class and section already exists.' });
    next(err);
  }
});

// ========================
// 3. TEACHERS
// ========================
router.get('/teachers', async (req, res, next) => {
  try {
    const { search = '', department = '' } = req.query;
    const rows = await withTenant(req.tenantId, async (client) => {
      const params = [];
      const where = [];
      if (search) {
        params.push(`%${search}%`);
        where.push(`(full_name ILIKE $${params.length} OR email ILIKE $${params.length} OR employee_code ILIKE $${params.length})`);
      }
      if (department) {
        params.push(department);
        where.push(`department = $${params.length}`);
      }
      const sql = `
        SELECT id, employee_code, full_name, email, phone, department, subjects,
               qualification, monthly_salary_inr, joining_date::text AS joining_date, status
        FROM teachers
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
        ORDER BY full_name
      `;
      const r = await client.query(sql, params);
      return r.rows.map((t) => ({ ...t, monthly_salary_inr: Number(t.monthly_salary_inr) }));
    });
    res.json({ teachers: rows });
  } catch (err) {
    next(err);
  }
});

const teacherSchema = z.object({
  fullName: z.string().min(2).max(140),
  email: z.string().email(),
  phone: z.string().max(32).default(''),
  department: z.string().min(2).max(80),
  subjects: z.array(z.string()).default([]),
  qualification: z.string().max(100).default(''),
  monthlySalaryInr: z.coerce.number().min(0).default(0),
  joiningDate: z.string().optional(),
  status: z.enum(['active', 'on_leave', 'inactive']).default('active'),
});

router.post('/teachers', async (req, res, next) => {
  try {
    const parsed = teacherSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid teacher details' });
    const v = parsed.data;
    const row = await withTenant(req.tenantId, async (client) => {
      const codeRes = await client.query(`SELECT code FROM tenants WHERE id = $1`, [req.tenantId]);
      const prefix = codeRes.rows[0]?.code || 'SCH';
      const cnt = await client.query(`SELECT COUNT(*)::int AS c FROM teachers`);
      const empCode = `${prefix}-T${String(cnt.rows[0].c + 1 + Math.floor(Math.random() * 90)).padStart(3, '0')}`;
      const r = await client.query(
        `INSERT INTO teachers (tenant_id, employee_code, full_name, email, phone, department, subjects, qualification, monthly_salary_inr, joining_date, status)
         VALUES ($1, $2, $3, LOWER($4), $5, $6, $7, $8, $9, COALESCE($10::date, CURRENT_DATE), $11)
         RETURNING *, joining_date::text AS joining_date`,
        [req.tenantId, empCode, v.fullName, v.email, v.phone, v.department, v.subjects, v.qualification, v.monthlySalaryInr, v.joiningDate || null, v.status]
      );
      return { ...r.rows[0], monthly_salary_inr: Number(r.rows[0].monthly_salary_inr) };
    });
    res.status(201).json({ teacher: row });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'A teacher with this email already exists in this school.' });
    next(err);
  }
});

router.put('/teachers/:id', async (req, res, next) => {
  try {
    const parsed = teacherSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid teacher details' });
    const v = parsed.data;
    const row = await withTenant(req.tenantId, async (client) => {
      const r = await client.query(
        `UPDATE teachers
         SET full_name = $1, email = LOWER($2), phone = $3, department = $4, subjects = $5,
             qualification = $6, monthly_salary_inr = $7, joining_date = COALESCE($8::date, joining_date), status = $9
         WHERE id = $10
         RETURNING *, joining_date::text AS joining_date`,
        [v.fullName, v.email, v.phone, v.department, v.subjects, v.qualification, v.monthlySalaryInr, v.joiningDate || null, v.status, req.params.id]
      );
      return r.rows[0] ? { ...r.rows[0], monthly_salary_inr: Number(r.rows[0].monthly_salary_inr) } : null;
    });
    if (!row) return res.status(404).json({ error: 'Teacher not found.' });
    res.json({ teacher: row });
  } catch (err) {
    next(err);
  }
});

router.delete('/teachers/:id', async (req, res, next) => {
  try {
    const ok = await withTenant(req.tenantId, async (client) => {
      const r = await client.query(`DELETE FROM teachers WHERE id = $1 RETURNING id`, [req.params.id]);
      return r.rowCount > 0;
    });
    if (!ok) return res.status(404).json({ error: 'Teacher not found.' });
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// ========================
// 4. STUDENTS
// ========================
router.get('/students', async (req, res, next) => {
  try {
    const { search = '', classId = '', status = '' } = req.query;
    const rows = await withTenant(req.tenantId, async (client) => {
      const params = [];
      const where = [];
      if (search) {
        params.push(`%${search}%`);
        where.push(`(s.full_name ILIKE $${params.length} OR s.admission_no ILIKE $${params.length} OR s.guardian_name ILIKE $${params.length})`);
      }
      if (classId) {
        params.push(classId);
        where.push(`s.class_id = $${params.length}`);
      }
      if (status) {
        params.push(status);
        where.push(`s.status = $${params.length}`);
      }
      const sql = `
        SELECT s.id, s.admission_no, s.full_name, s.gender, s.dob::text AS dob, s.class_id, s.roll_no,
               s.guardian_name, s.guardian_phone, s.guardian_email, s.address,
               s.admission_date::text AS admission_date, s.status,
               c.name || ' - ' || c.section AS class_name,
               COALESCE((SELECT ROUND(AVG(CASE WHEN a.status IN ('present','late') THEN 100 ELSE 0 END))::int FROM attendance a WHERE a.student_id = s.id), 0) AS attendance_pct,
               COALESCE((SELECT SUM(fi.amount - fi.paid_amount)::numeric FROM fee_invoices fi WHERE fi.student_id = s.id), 0) AS fee_due_inr
        FROM students s
        LEFT JOIN classes c ON c.id = s.class_id
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
        ORDER BY c.name, c.section, s.roll_no, s.full_name
      `;
      const r = await client.query(sql, params);
      return r.rows.map((s) => ({ ...s, fee_due_inr: Number(s.fee_due_inr) }));
    });
    res.json({ students: rows });
  } catch (err) {
    next(err);
  }
});

router.get('/students/:id', async (req, res, next) => {
  try {
    const data = await withTenant(req.tenantId, async (client) => {
      const sRes = await client.query(
        `SELECT s.*, s.dob::text AS dob, s.admission_date::text AS admission_date,
                c.name || ' - ' || c.section AS class_name
         FROM students s
         LEFT JOIN classes c ON c.id = s.class_id
         WHERE s.id = $1`,
        [req.params.id]
      );
      if (!sRes.rows[0]) return null;
      const att = await client.query(
        `SELECT attendance_date::text AS date, status, remarks
         FROM attendance WHERE student_id = $1 ORDER BY attendance_date DESC LIMIT 14`,
        [req.params.id]
      );
      const invoices = await client.query(
        `SELECT id, invoice_no, title, amount, paid_amount, due_date::text AS due_date, status, academic_term
         FROM fee_invoices WHERE student_id = $1 ORDER BY due_date DESC`,
        [req.params.id]
      );
      const grades = await client.query(
        `SELECT g.marks_obtained, g.grade_letter, g.remarks,
                e.name AS exam_name, e.term, e.subject, e.max_marks, e.passing_marks, e.exam_date::text AS exam_date
         FROM exam_grades g
         JOIN exams e ON e.id = g.exam_id
         WHERE g.student_id = $1
         ORDER BY e.exam_date DESC`,
        [req.params.id]
      );
      return {
        student: sRes.rows[0],
        attendance: att.rows,
        invoices: invoices.rows.map((i) => ({ ...i, amount: Number(i.amount), paid_amount: Number(i.paid_amount) })),
        grades: grades.rows.map((g) => ({ ...g, marks_obtained: Number(g.marks_obtained), max_marks: Number(g.max_marks), passing_marks: Number(g.passing_marks) })),
      };
    });
    if (!data) return res.status(404).json({ error: 'Student not found.' });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

const studentSchema = z.object({
  fullName: z.string().min(2).max(140),
  gender: z.enum(['Male', 'Female', 'Other']).default('Male'),
  dob: z.string().optional().nullable(),
  classId: z.string().uuid().optional().nullable(),
  rollNo: z.preprocess(
    (val) => (val === '' || val === null || val === undefined ? null : val),
    z.coerce.number().int().min(1).max(999).nullable()
  ).optional(),
  guardianName: z.string().max(140).default(''),
  guardianPhone: z.string().max(32).default(''),
  guardianEmail: z.string().max(160).default(''),
  address: z.string().max(400).default(''),
  status: z.enum(['active', 'inactive', 'graduated']).default('active'),
});

router.post('/students', async (req, res, next) => {
  try {
    const parsed = studentSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid student data' });
    const v = parsed.data;
    const row = await withTenant(req.tenantId, async (client) => {
      const codeRes = await client.query(`SELECT code FROM tenants WHERE id = $1`, [req.tenantId]);
      const prefix = codeRes.rows[0]?.code || 'SCH';
      const cnt = await client.query(`SELECT COUNT(*)::int AS c FROM students`);
      const admNo = `${prefix}-2026-${String(cnt.rows[0].c + 1 + Math.floor(Math.random() * 50)).padStart(3, '0')}`;
      const r = await client.query(
        `INSERT INTO students (tenant_id, admission_no, full_name, gender, dob, class_id, roll_no, guardian_name, guardian_phone, guardian_email, address, status)
         VALUES ($1, $2, $3, $4, $5::date, $6, $7, $8, $9, $10, $11, $12)
         RETURNING *, dob::text AS dob, admission_date::text AS admission_date`,
        [req.tenantId, admNo, v.fullName, v.gender, v.dob || null, v.classId || null, v.rollNo || null, v.guardianName, v.guardianPhone, v.guardianEmail, v.address, v.status]
      );
      return r.rows[0];
    });
    res.status(201).json({ student: row });
  } catch (err) {
    next(err);
  }
});

router.put('/students/:id', async (req, res, next) => {
  try {
    const parsed = studentSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid student data' });
    const v = parsed.data;
    const row = await withTenant(req.tenantId, async (client) => {
      const r = await client.query(
        `UPDATE students
         SET full_name = $1, gender = $2, dob = $3::date, class_id = $4, roll_no = $5,
             guardian_name = $6, guardian_phone = $7, guardian_email = $8, address = $9, status = $10
         WHERE id = $11
         RETURNING *, dob::text AS dob, admission_date::text AS admission_date`,
        [v.fullName, v.gender, v.dob || null, v.classId || null, v.rollNo || null, v.guardianName, v.guardianPhone, v.guardianEmail, v.address, v.status, req.params.id]
      );
      return r.rows[0] || null;
    });
    if (!row) return res.status(404).json({ error: 'Student not found.' });
    res.json({ student: row });
  } catch (err) {
    next(err);
  }
});

router.delete('/students/:id', async (req, res, next) => {
  try {
    const ok = await withTenant(req.tenantId, async (client) => {
      const r = await client.query(`DELETE FROM students WHERE id = $1 RETURNING id`, [req.params.id]);
      return r.rowCount > 0;
    });
    if (!ok) return res.status(404).json({ error: 'Student not found.' });
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// ========================
// 5. ATTENDANCE
// ========================
router.get('/attendance/sheet', async (req, res, next) => {
  try {
    const { classId, date } = req.query;
    if (!classId || !date) return res.status(400).json({ error: 'classId and date are required.' });
    const rows = await withTenant(req.tenantId, async (client) => {
      const r = await client.query(
        `SELECT s.id AS student_id, s.admission_no, s.full_name, s.roll_no,
                COALESCE(a.status, 'present') AS status,
                COALESCE(a.remarks, '') AS remarks,
                (a.id IS NOT NULL) AS is_saved
         FROM students s
         LEFT JOIN attendance a ON a.student_id = s.id AND a.attendance_date = $2::date
         WHERE s.class_id = $1 AND s.status = 'active'
         ORDER BY s.roll_no, s.full_name`,
        [classId, date]
      );
      return r.rows;
    });
    res.json({ sheet: rows });
  } catch (err) {
    next(err);
  }
});

const attendanceSaveSchema = z.object({
  classId: z.string().uuid(),
  date: z.string().min(8),
  records: z.array(
    z.object({
      studentId: z.string().uuid(),
      status: z.enum(['present', 'absent', 'late', 'excused']),
      remarks: z.string().max(200).default(''),
    })
  ),
});

router.post('/attendance/save', async (req, res, next) => {
  try {
    const parsed = attendanceSaveSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid attendance payload.' });
    const { classId, date, records } = parsed.data;
    await withTenant(req.tenantId, async (client) => {
      for (const rec of records) {
        await client.query(
          `INSERT INTO attendance (tenant_id, student_id, class_id, attendance_date, status, remarks, marked_by, updated_at)
           VALUES ($1, $2, $3, $4::date, $5, $6, $7, NOW())
           ON CONFLICT (tenant_id, student_id, attendance_date)
           DO UPDATE SET status = EXCLUDED.status, remarks = EXCLUDED.remarks, marked_by = EXCLUDED.marked_by, updated_at = NOW()`,
          [req.tenantId, rec.studentId, classId, date, rec.status, rec.remarks, req.user.userId]
        );
      }
    });
    res.json({ saved: records.length });
  } catch (err) {
    next(err);
  }
});

router.get('/attendance/summary', async (req, res, next) => {
  try {
    const { classId = '' } = req.query;
    const rows = await withTenant(req.tenantId, async (client) => {
      const params = [];
      let filter = '';
      if (classId) {
        params.push(classId);
        filter = `AND s.class_id = $1`;
      }
      const r = await client.query(
        `SELECT s.id AS student_id, s.admission_no, s.full_name, c.name || ' - ' || c.section AS class_name,
                COUNT(a.id)::int AS total_days,
                COUNT(a.id) FILTER (WHERE a.status = 'present')::int AS present_days,
                COUNT(a.id) FILTER (WHERE a.status = 'late')::int AS late_days,
                COUNT(a.id) FILTER (WHERE a.status = 'absent')::int AS absent_days,
                COUNT(a.id) FILTER (WHERE a.status = 'excused')::int AS excused_days,
                COALESCE(ROUND(AVG(CASE WHEN a.status IN ('present','late') THEN 100 ELSE 0 END))::int, 0) AS percentage
         FROM students s
         LEFT JOIN classes c ON c.id = s.class_id
         LEFT JOIN attendance a ON a.student_id = s.id
         WHERE s.status = 'active' ${filter}
         GROUP BY s.id, c.name, c.section
         ORDER BY percentage ASC, s.full_name`,
        params
      );
      return r.rows;
    });
    res.json({ summary: rows });
  } catch (err) {
    next(err);
  }
});

// ========================
// 6. FEES
// ========================
router.get('/fees', async (req, res, next) => {
  try {
    const { status = '', classId = '', search = '' } = req.query;
    const data = await withTenant(req.tenantId, async (client) => {
      const params = [];
      const where = [];
      if (status) {
        params.push(status);
        where.push(`fi.status = $${params.length}`);
      }
      if (classId) {
        params.push(classId);
        where.push(`s.class_id = $${params.length}`);
      }
      if (search) {
        params.push(`%${search}%`);
        where.push(`(s.full_name ILIKE $${params.length} OR fi.invoice_no ILIKE $${params.length} OR fi.title ILIKE $${params.length})`);
      }

      const invoices = await client.query(
        `SELECT fi.id, fi.invoice_no, fi.student_id, fi.title, fi.category,
                fi.amount, fi.paid_amount, (fi.amount - fi.paid_amount) AS balance,
                fi.due_date::text AS due_date, fi.status, fi.academic_term,
                s.full_name AS student_name, s.admission_no,
                c.name || ' - ' || c.section AS class_name
         FROM fee_invoices fi
         JOIN students s ON s.id = fi.student_id
         LEFT JOIN classes c ON c.id = s.class_id
         ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
         ORDER BY CASE fi.status WHEN 'overdue' THEN 1 WHEN 'pending' THEN 2 WHEN 'partial' THEN 3 ELSE 4 END, fi.due_date ASC`,
        params
      );

      const totals = await client.query(`
        SELECT
          COALESCE(SUM(amount), 0)::numeric AS total_billed,
          COALESCE(SUM(paid_amount), 0)::numeric AS total_collected,
          COALESCE(SUM(amount - paid_amount), 0)::numeric AS total_pending,
          COUNT(*) FILTER (WHERE status = 'overdue')::int AS overdue_count
        FROM fee_invoices
      `);

      const payments = await client.query(`
        SELECT p.id, p.receipt_no, p.invoice_id, p.amount, p.payment_mode, p.reference_no, p.paid_at,
               s.full_name AS student_name, s.admission_no, fi.title AS invoice_title, fi.invoice_no
        FROM fee_payments p
        JOIN students s ON s.id = p.student_id
        JOIN fee_invoices fi ON fi.id = p.invoice_id
        ORDER BY p.paid_at DESC
        LIMIT 30
      `);

      return {
        invoices: invoices.rows.map((i) => ({
          ...i,
          amount: Number(i.amount),
          paid_amount: Number(i.paid_amount),
          balance: Number(i.balance),
        })),
        totals: {
          total_billed: Number(totals.rows[0].total_billed),
          total_collected: Number(totals.rows[0].total_collected),
          total_pending: Number(totals.rows[0].total_pending),
          overdue_count: totals.rows[0].overdue_count,
        },
        payments: payments.rows.map((p) => ({ ...p, amount: Number(p.amount) })),
      };
    });

    res.json(data);
  } catch (err) {
    next(err);
  }
});

const invoiceCreateSchema = z.object({
  mode: z.enum(['single', 'class']).default('single'),
  studentId: z.string().uuid().optional(),
  classId: z.string().uuid().optional(),
  title: z.string().min(2).max(160),
  category: z.string().min(2).max(64).default('Tuition'),
  amount: z.coerce.number().positive(),
  dueDate: z.string().min(8),
  academicTerm: z.string().max(40).default('Term 2 (2026-27)'),
});

router.post('/fees/invoices', async (req, res, next) => {
  try {
    const parsed = invoiceCreateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid invoice details' });
    const v = parsed.data;
    const createdCount = await withTenant(req.tenantId, async (client) => {
      const codeRes = await client.query(`SELECT code FROM tenants WHERE id = $1`, [req.tenantId]);
      const prefix = codeRes.rows[0]?.code || 'SCH';

      let targetStudentIds = [];
      if (v.mode === 'single' && v.studentId) {
        targetStudentIds = [v.studentId];
      } else if (v.mode === 'class' && v.classId) {
        const sr = await client.query(`SELECT id FROM students WHERE class_id = $1 AND status = 'active'`, [v.classId]);
        targetStudentIds = sr.rows.map((r) => r.id);
      }
      if (!targetStudentIds.length) return 0;

      const status = computeInvoiceStatus(v.amount, 0, v.dueDate);
      const baseNum = Math.floor(Date.now() % 100000);
      for (let i = 0; i < targetStudentIds.length; i++) {
        const invNo = `INV-${prefix}-${baseNum}${String(i + 1).padStart(2, '0')}`;
        await client.query(
          `INSERT INTO fee_invoices (tenant_id, invoice_no, student_id, title, category, amount, paid_amount, due_date, status, academic_term)
           VALUES ($1, $2, $3, $4, $5, $6, 0, $7::date, $8, $9)`,
          [req.tenantId, invNo, targetStudentIds[i], v.title, v.category, v.amount, v.dueDate, status, v.academicTerm]
        );
      }
      return targetStudentIds.length;
    });

    if (createdCount === 0) return res.status(400).json({ error: 'No eligible students found for invoice generation.' });
    res.status(201).json({ created: createdCount });
  } catch (err) {
    next(err);
  }
});

const paymentSchema = z.object({
  invoiceId: z.string().uuid(),
  amount: z.coerce.number().positive(),
  paymentMode: z.enum(['UPI', 'Bank Transfer', 'Cash', 'Card', 'Cheque']),
  referenceNo: z.string().max(80).default(''),
});

router.post('/fees/payments', async (req, res, next) => {
  try {
    const parsed = paymentSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid payment details' });
    const v = parsed.data;

    const receipt = await withTenant(req.tenantId, async (client) => {
      const invRes = await client.query(`SELECT * FROM fee_invoices WHERE id = $1 FOR UPDATE`, [v.invoiceId]);
      const inv = invRes.rows[0];
      if (!inv) return { error: 'Invoice not found', code: 404 };

      const balance = Number(inv.amount) - Number(inv.paid_amount);
      if (v.amount > balance + 0.01) {
        return { error: `Amount exceeds remaining balance of ₹${balance.toFixed(2)}.`, code: 400 };
      }

      const codeRes = await client.query(`SELECT code FROM tenants WHERE id = $1`, [req.tenantId]);
      const prefix = codeRes.rows[0]?.code || 'SCH';
      const receiptNo = `RCP-${prefix}-${Math.floor(Date.now() % 1000000)}`;

      const payRes = await client.query(
        `INSERT INTO fee_payments (tenant_id, receipt_no, invoice_id, student_id, amount, payment_mode, reference_no, recorded_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [req.tenantId, receiptNo, inv.id, inv.student_id, v.amount, v.paymentMode, v.referenceNo || `TXN${Date.now().toString().slice(-6)}`, req.user.userId]
      );

      const newPaid = Number(inv.paid_amount) + Number(v.amount);
      const newStatus = computeInvoiceStatus(inv.amount, newPaid, inv.due_date);
      await client.query(
        `UPDATE fee_invoices SET paid_amount = $1, status = $2 WHERE id = $3`,
        [newPaid, newStatus, inv.id]
      );

      return { payment: { ...payRes.rows[0], amount: Number(payRes.rows[0].amount) }, newStatus, newPaid };
    });

    if (receipt.error) return res.status(receipt.code).json({ error: receipt.error });
    res.status(201).json(receipt);
  } catch (err) {
    next(err);
  }
});

// ========================
// 7. EXAMS & GRADES
// ========================
router.get('/exams', async (req, res, next) => {
  try {
    const rows = await withTenant(req.tenantId, async (client) => {
      const r = await client.query(`
        SELECT e.id, e.name, e.term, e.class_id, e.subject, e.exam_date::text AS exam_date,
               e.max_marks, e.passing_marks,
               c.name || ' - ' || c.section AS class_name,
               (SELECT COUNT(*)::int FROM students s WHERE s.class_id = e.class_id AND s.status = 'active') AS student_count,
               (SELECT COUNT(*)::int FROM exam_grades g WHERE g.exam_id = e.id) AS graded_count,
               (SELECT ROUND(AVG(g.marks_obtained), 1)::numeric FROM exam_grades g WHERE g.exam_id = e.id) AS avg_marks
        FROM exams e
        JOIN classes c ON c.id = e.class_id
        ORDER BY e.exam_date DESC
      `);
      return r.rows.map((e) => ({
        ...e,
        max_marks: Number(e.max_marks),
        passing_marks: Number(e.passing_marks),
        avg_marks: e.avg_marks !== null ? Number(e.avg_marks) : null,
      }));
    });
    res.json({ exams: rows });
  } catch (err) {
    next(err);
  }
});

const examCreateSchema = z.object({
  name: z.string().min(2).max(140),
  term: z.string().min(2).max(64).default('Term 2 (2026-27)'),
  classId: z.string().uuid(),
  subject: z.string().min(2).max(80),
  examDate: z.string().min(8),
  maxMarks: z.coerce.number().positive().default(100),
  passingMarks: z.coerce.number().min(0).default(35),
});

router.post('/exams', async (req, res, next) => {
  try {
    const parsed = examCreateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid exam details' });
    const v = parsed.data;
    const row = await withTenant(req.tenantId, async (client) => {
      const r = await client.query(
        `INSERT INTO exams (tenant_id, name, term, class_id, subject, exam_date, max_marks, passing_marks)
         VALUES ($1, $2, $3, $4, $5, $6::date, $7, $8)
         RETURNING *, exam_date::text AS exam_date`,
        [req.tenantId, v.name, v.term, v.classId, v.subject, v.examDate, v.maxMarks, v.passingMarks]
      );
      return r.rows[0];
    });
    res.status(201).json({ exam: { ...row, max_marks: Number(row.max_marks), passing_marks: Number(row.passing_marks) } });
  } catch (err) {
    next(err);
  }
});

router.get('/exams/:id/grades', async (req, res, next) => {
  try {
    const data = await withTenant(req.tenantId, async (client) => {
      const eRes = await client.query(
        `SELECT e.*, e.exam_date::text AS exam_date, c.name || ' - ' || c.section AS class_name
         FROM exams e
         JOIN classes c ON c.id = e.class_id
         WHERE e.id = $1`,
        [req.params.id]
      );
      const exam = eRes.rows[0];
      if (!exam) return null;

      const sheet = await client.query(
        `SELECT s.id AS student_id, s.admission_no, s.full_name, s.roll_no,
                g.marks_obtained, g.grade_letter, COALESCE(g.remarks, '') AS remarks
         FROM students s
         LEFT JOIN exam_grades g ON g.student_id = s.id AND g.exam_id = $1
         WHERE s.class_id = $2 AND s.status = 'active'
         ORDER BY s.roll_no, s.full_name`,
        [exam.id, exam.class_id]
      );

      return {
        exam: { ...exam, max_marks: Number(exam.max_marks), passing_marks: Number(exam.passing_marks) },
        sheet: sheet.rows.map((r) => ({
          ...r,
          marks_obtained: r.marks_obtained !== null ? Number(r.marks_obtained) : '',
        })),
      };
    });
    if (!data) return res.status(404).json({ error: 'Exam not found.' });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

const saveGradesSchema = z.object({
  grades: z.array(
    z.object({
      studentId: z.string().uuid(),
      marksObtained: z.coerce.number().min(0),
      remarks: z.string().max(200).default(''),
    })
  ),
});

router.post('/exams/:id/grades', async (req, res, next) => {
  try {
    const parsed = saveGradesSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid marks payload.' });
    const result = await withTenant(req.tenantId, async (client) => {
      const eRes = await client.query(`SELECT id, max_marks FROM exams WHERE id = $1`, [req.params.id]);
      if (!eRes.rows[0]) return { error: 'Exam not found', code: 404 };
      const maxMarks = Number(eRes.rows[0].max_marks);

      for (const g of parsed.data.grades) {
        const clamped = Math.min(Number(g.marksObtained), maxMarks);
        const letter = computeGrade(clamped, maxMarks);
        await client.query(
          `INSERT INTO exam_grades (tenant_id, exam_id, student_id, marks_obtained, grade_letter, remarks, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, NOW())
           ON CONFLICT (tenant_id, exam_id, student_id)
           DO UPDATE SET marks_obtained = EXCLUDED.marks_obtained, grade_letter = EXCLUDED.grade_letter, remarks = EXCLUDED.remarks, updated_at = NOW()`,
          [req.tenantId, req.params.id, g.studentId, clamped, letter, g.remarks]
        );
      }
      return { saved: parsed.data.grades.length };
    });
    if (result.error) return res.status(result.code).json({ error: result.error });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Printable Student Report Card
router.get('/report-card/:studentId', async (req, res, next) => {
  try {
    const data = await withTenant(req.tenantId, async (client) => {
      const sRes = await client.query(
        `SELECT s.id, s.admission_no, s.full_name, s.roll_no, s.guardian_name,
                c.name || ' - ' || c.section AS class_name
         FROM students s
         LEFT JOIN classes c ON c.id = s.class_id
         WHERE s.id = $1`,
        [req.params.studentId]
      );
      if (!sRes.rows[0]) return null;

      const grades = await client.query(
        `SELECT e.name AS exam_name, e.term, e.subject, e.exam_date::text AS exam_date,
                e.max_marks, e.passing_marks, g.marks_obtained, g.grade_letter, g.remarks
         FROM exam_grades g
         JOIN exams e ON e.id = g.exam_id
         WHERE g.student_id = $1
         ORDER BY e.exam_date ASC`,
        [req.params.studentId]
      );

      const mapped = grades.rows.map((g) => ({
        ...g,
        max_marks: Number(g.max_marks),
        passing_marks: Number(g.passing_marks),
        marks_obtained: Number(g.marks_obtained),
      }));
      const totalObtained = mapped.reduce((a, b) => a + b.marks_obtained, 0);
      const totalMax = mapped.reduce((a, b) => a + b.max_marks, 0);
      const percentage = totalMax > 0 ? Math.round((totalObtained / totalMax) * 1000) / 10 : 0;

      return {
        student: sRes.rows[0],
        subjects: mapped,
        summary: {
          totalObtained,
          totalMax,
          percentage,
          overallGrade: totalMax > 0 ? computeGrade(totalObtained, totalMax) : '—',
        },
      };
    });
    if (!data) return res.status(404).json({ error: 'Student not found.' });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

export default router;
