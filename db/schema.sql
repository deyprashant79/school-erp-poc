-- CloudBase School ERP — Multi-Tenant PostgreSQL Schema with Row-Level Security (RLS)
-- Pooled shared-database architecture: every tenant-scoped table has tenant_id + FORCE RLS.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Non-superuser application role so PostgreSQL strictly enforces RLS policies
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'erp_app') THEN
    CREATE ROLE erp_app WITH LOGIN PASSWORD 'erp_app_secret' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

-- Helper functions reading transaction-local session context
CREATE OR REPLACE FUNCTION current_app_tenant_id() RETURNS UUID AS $$
  SELECT NULLIF(current_setting('app.current_tenant_id', true), '')::uuid;
$$ LANGUAGE SQL STABLE;

CREATE OR REPLACE FUNCTION is_app_super_admin() RETURNS BOOLEAN AS $$
  SELECT COALESCE(current_setting('app.is_super_admin', true), 'false') = 'true';
$$ LANGUAGE SQL STABLE;

-- 1. Tenants (Schools) — platform-level registry
CREATE TABLE IF NOT EXISTS tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(160) NOT NULL,
  code VARCHAR(16) NOT NULL UNIQUE,
  subdomain VARCHAR(64) NOT NULL UNIQUE,
  board VARCHAR(40) NOT NULL DEFAULT 'CBSE',
  city VARCHAR(80) NOT NULL DEFAULT '',
  state VARCHAR(80) NOT NULL DEFAULT '',
  contact_email VARCHAR(160) NOT NULL,
  contact_phone VARCHAR(32) NOT NULL DEFAULT '',
  academic_year VARCHAR(20) NOT NULL DEFAULT '2026-27',
  plan VARCHAR(32) NOT NULL DEFAULT 'starter' CHECK (plan IN ('trial', 'starter', 'growth', 'enterprise')),
  monthly_fee_inr NUMERIC(10, 2) NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'trial', 'suspended')),
  accent_color VARCHAR(16) NOT NULL DEFAULT '#0F766E',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Users (Super Admins have tenant_id = NULL, School users have tenant_id set)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
  full_name VARCHAR(140) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(32) NOT NULL CHECK (role IN ('super_admin', 'school_admin', 'teacher', 'accountant')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Teachers
CREATE TABLE IF NOT EXISTS teachers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  employee_code VARCHAR(32) NOT NULL,
  full_name VARCHAR(140) NOT NULL,
  email VARCHAR(160) NOT NULL,
  phone VARCHAR(32) NOT NULL DEFAULT '',
  department VARCHAR(80) NOT NULL,
  subjects TEXT[] NOT NULL DEFAULT '{}',
  qualification VARCHAR(100) NOT NULL DEFAULT '',
  monthly_salary_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  joining_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status VARCHAR(24) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'on_leave', 'inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, employee_code),
  UNIQUE (tenant_id, email)
);

-- 4. Classes & Sections
CREATE TABLE IF NOT EXISTS classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name VARCHAR(64) NOT NULL,
  section VARCHAR(16) NOT NULL DEFAULT 'A',
  academic_year VARCHAR(20) NOT NULL DEFAULT '2026-27',
  class_teacher_id UUID REFERENCES teachers(id) ON DELETE SET NULL,
  room_number VARCHAR(32) NOT NULL DEFAULT '',
  capacity INT NOT NULL DEFAULT 40,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, name, section, academic_year)
);

-- 5. Students
CREATE TABLE IF NOT EXISTS students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  admission_no VARCHAR(40) NOT NULL,
  full_name VARCHAR(140) NOT NULL,
  gender VARCHAR(16) NOT NULL DEFAULT 'Other' CHECK (gender IN ('Male', 'Female', 'Other')),
  dob DATE,
  class_id UUID REFERENCES classes(id) ON DELETE SET NULL,
  roll_no INT,
  guardian_name VARCHAR(140) NOT NULL DEFAULT '',
  guardian_phone VARCHAR(32) NOT NULL DEFAULT '',
  guardian_email VARCHAR(160) NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  admission_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status VARCHAR(24) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'graduated')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, admission_no)
);

-- 6. Attendance
CREATE TABLE IF NOT EXISTS attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  status VARCHAR(16) NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused')),
  remarks VARCHAR(200) NOT NULL DEFAULT '',
  marked_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, student_id, attendance_date)
);

-- 7. Fee Invoices
CREATE TABLE IF NOT EXISTS fee_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  invoice_no VARCHAR(48) NOT NULL,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  title VARCHAR(160) NOT NULL,
  category VARCHAR(64) NOT NULL DEFAULT 'Tuition',
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  due_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('paid', 'partial', 'pending', 'overdue')),
  academic_term VARCHAR(40) NOT NULL DEFAULT 'Term 2 (2026-27)',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, invoice_no)
);

-- 8. Fee Payments
CREATE TABLE IF NOT EXISTS fee_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  receipt_no VARCHAR(48) NOT NULL,
  invoice_id UUID NOT NULL REFERENCES fee_invoices(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  payment_mode VARCHAR(32) NOT NULL CHECK (payment_mode IN ('UPI', 'Bank Transfer', 'Cash', 'Card', 'Cheque')),
  reference_no VARCHAR(80) NOT NULL DEFAULT '',
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (tenant_id, receipt_no)
);

-- 9. Exams
CREATE TABLE IF NOT EXISTS exams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name VARCHAR(140) NOT NULL,
  term VARCHAR(64) NOT NULL DEFAULT 'Mid-Term 2026-27',
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  subject VARCHAR(80) NOT NULL,
  exam_date DATE NOT NULL,
  max_marks NUMERIC(6, 2) NOT NULL DEFAULT 100 CHECK (max_marks > 0),
  passing_marks NUMERIC(6, 2) NOT NULL DEFAULT 35 CHECK (passing_marks >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Exam Grades / Marks
CREATE TABLE IF NOT EXISTS exam_grades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  exam_id UUID NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  marks_obtained NUMERIC(6, 2) NOT NULL CHECK (marks_obtained >= 0),
  grade_letter VARCHAR(4) NOT NULL DEFAULT 'C',
  remarks VARCHAR(200) NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, exam_id, student_id)
);

-- Performance indexes for tenant-scoped queries
CREATE INDEX IF NOT EXISTS idx_teachers_tenant ON teachers(tenant_id);
CREATE INDEX IF NOT EXISTS idx_classes_tenant ON classes(tenant_id);
CREATE INDEX IF NOT EXISTS idx_students_tenant_class ON students(tenant_id, class_id);
CREATE INDEX IF NOT EXISTS idx_attendance_tenant_date ON attendance(tenant_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_attendance_tenant_student ON attendance(tenant_id, student_id);
CREATE INDEX IF NOT EXISTS idx_fee_invoices_tenant_status ON fee_invoices(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_fee_payments_tenant_invoice ON fee_payments(tenant_id, invoice_id);
CREATE INDEX IF NOT EXISTS idx_exams_tenant_class ON exams(tenant_id, class_id);
CREATE INDEX IF NOT EXISTS idx_exam_grades_tenant_exam ON exam_grades(tenant_id, exam_id);

-- Grant permissions to non-superuser app role
GRANT USAGE ON SCHEMA public TO erp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO erp_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO erp_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO erp_app;

-- ============================================================
-- ROW-LEVEL SECURITY (RLS) POLICIES
-- ============================================================
-- Enable & FORCE RLS on all tenant-scoped tables so even table owners cannot skip it
ALTER TABLE teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE teachers FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_teachers ON teachers;
CREATE POLICY tenant_isolation_teachers ON teachers
  USING (is_app_super_admin() OR tenant_id = current_app_tenant_id())
  WITH CHECK (is_app_super_admin() OR tenant_id = current_app_tenant_id());

ALTER TABLE classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE classes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_classes ON classes;
CREATE POLICY tenant_isolation_classes ON classes
  USING (is_app_super_admin() OR tenant_id = current_app_tenant_id())
  WITH CHECK (is_app_super_admin() OR tenant_id = current_app_tenant_id());

ALTER TABLE students ENABLE ROW LEVEL SECURITY;
ALTER TABLE students FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_students ON students;
CREATE POLICY tenant_isolation_students ON students
  USING (is_app_super_admin() OR tenant_id = current_app_tenant_id())
  WITH CHECK (is_app_super_admin() OR tenant_id = current_app_tenant_id());

ALTER TABLE attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_attendance ON attendance;
CREATE POLICY tenant_isolation_attendance ON attendance
  USING (is_app_super_admin() OR tenant_id = current_app_tenant_id())
  WITH CHECK (is_app_super_admin() OR tenant_id = current_app_tenant_id());

ALTER TABLE fee_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE fee_invoices FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_fee_invoices ON fee_invoices;
CREATE POLICY tenant_isolation_fee_invoices ON fee_invoices
  USING (is_app_super_admin() OR tenant_id = current_app_tenant_id())
  WITH CHECK (is_app_super_admin() OR tenant_id = current_app_tenant_id());

ALTER TABLE fee_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE fee_payments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_fee_payments ON fee_payments;
CREATE POLICY tenant_isolation_fee_payments ON fee_payments
  USING (is_app_super_admin() OR tenant_id = current_app_tenant_id())
  WITH CHECK (is_app_super_admin() OR tenant_id = current_app_tenant_id());

ALTER TABLE exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE exams FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_exams ON exams;
CREATE POLICY tenant_isolation_exams ON exams
  USING (is_app_super_admin() OR tenant_id = current_app_tenant_id())
  WITH CHECK (is_app_super_admin() OR tenant_id = current_app_tenant_id());

ALTER TABLE exam_grades ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam_grades FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_exam_grades ON exam_grades;
CREATE POLICY tenant_isolation_exam_grades ON exam_grades
  USING (is_app_super_admin() OR tenant_id = current_app_tenant_id())
  WITH CHECK (is_app_super_admin() OR tenant_id = current_app_tenant_id());
