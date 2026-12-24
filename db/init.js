import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import bcrypt from 'bcryptjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ADMIN_URL = process.env.ADMIN_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/school_erp';

function computeGrade(marks, maxMarks) {
  const pct = (marks / maxMarks) * 100;
  if (pct >= 91) return 'A1';
  if (pct >= 81) return 'A2';
  if (pct >= 71) return 'B1';
  if (pct >= 61) return 'B2';
  if (pct >= 51) return 'C1';
  if (pct >= 41) return 'C2';
  if (pct >= 35) return 'D';
  return 'E';
}

function daysAgo(n) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

function daysFromNow(n) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

async function seedTenantData(client, tenantId, cfg) {
  const schoolAdminHash = await bcrypt.hash('School@123', 10);

  await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantId]);
  await client.query(`SELECT set_config('app.is_super_admin', 'true', true)`);

  // School Admin user
  const userRes = await client.query(
    `INSERT INTO users (tenant_id, full_name, email, password_hash, role)
     VALUES ($1, $2, $3, $4, 'school_admin')
     ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name
     RETURNING id`,
    [tenantId, cfg.adminName, cfg.adminEmail, schoolAdminHash]
  );
  const adminUserId = userRes.rows[0].id;

  // Teachers
  const teacherIds = [];
  for (let i = 0; i < cfg.teachers.length; i++) {
    const t = cfg.teachers[i];
    const empCode = `${cfg.code}-T${String(i + 1).padStart(3, '0')}`;
    const res = await client.query(
      `INSERT INTO teachers (tenant_id, employee_code, full_name, email, phone, department, subjects, qualification, monthly_salary_inr, joining_date, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (tenant_id, employee_code) DO UPDATE SET full_name = EXCLUDED.full_name
       RETURNING id`,
      [tenantId, empCode, t.name, t.email, t.phone, t.department, t.subjects, t.qualification, t.salary, t.joiningDate, t.status || 'active']
    );
    teacherIds.push(res.rows[0].id);
  }

  // Classes
  const classIds = [];
  for (let i = 0; i < cfg.classes.length; i++) {
    const c = cfg.classes[i];
    const res = await client.query(
      `INSERT INTO classes (tenant_id, name, section, academic_year, class_teacher_id, room_number, capacity)
       VALUES ($1, $2, $3, '2026-27', $4, $5, $6)
       ON CONFLICT (tenant_id, name, section, academic_year) DO UPDATE SET room_number = EXCLUDED.room_number
       RETURNING id`,
      [tenantId, c.name, c.section, teacherIds[i % teacherIds.length] || null, c.room, c.capacity || 40]
    );
    classIds.push(res.rows[0].id);
  }

  // Students
  const studentRows = [];
  for (let i = 0; i < cfg.students.length; i++) {
    const s = cfg.students[i];
    const classId = classIds[s.classIdx % classIds.length];
    const admNo = `${cfg.code}-2026-${String(i + 1).padStart(3, '0')}`;
    const res = await client.query(
      `INSERT INTO students (tenant_id, admission_no, full_name, gender, dob, class_id, roll_no, guardian_name, guardian_phone, guardian_email, address, admission_date, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'active')
       ON CONFLICT (tenant_id, admission_no) DO UPDATE SET full_name = EXCLUDED.full_name
       RETURNING id, class_id`,
      [tenantId, admNo, s.name, s.gender, s.dob, classId, (i % 8) + 1, s.guardian, s.phone, s.email, s.address, s.admDate || '2026-04-05']
    );
    studentRows.push({ id: res.rows[0].id, classId: res.rows[0].class_id, name: s.name, idx: i });
  }

  // Attendance for the last 7 days (skip Sundays if needed, use last 7 dates for rich chart)
  const statuses = ['present', 'present', 'present', 'present', 'present', 'present', 'late', 'absent', 'present', 'present', 'excused'];
  for (let dayOffset = 6; dayOffset >= 0; dayOffset--) {
    const dateStr = daysAgo(dayOffset);
    for (const s of studentRows) {
      const hash = (s.idx * 7 + dayOffset * 13 + cfg.seedOffset) % statuses.length;
      const st = statuses[hash];
      const remark = st === 'late' ? 'Bus delay' : st === 'absent' ? 'Uninformed leave' : st === 'excused' ? 'Medical note submitted' : '';
      await client.query(
        `INSERT INTO attendance (tenant_id, student_id, class_id, attendance_date, status, remarks, marked_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (tenant_id, student_id, attendance_date) DO NOTHING`,
        [tenantId, s.id, s.classId, dateStr, st, remark, adminUserId]
      );
    }
  }

  // Fee Invoices & Payments
  const paymentModes = ['UPI', 'Bank Transfer', 'Card', 'Cash', 'Cheque'];
  for (let i = 0; i < studentRows.length; i++) {
    const s = studentRows[i];
    const invNo = `INV-${cfg.code}-${String(i + 1).padStart(4, '0')}`;
    const baseAmt = cfg.tuitionAmount;
    let paidAmt = baseAmt;
    let status = 'paid';
    let dueDate = daysAgo(10);

    if (i % 5 === 1) {
      paidAmt = Math.round(baseAmt * 0.5);
      status = 'partial';
      dueDate = daysFromNow(12);
    } else if (i % 5 === 2) {
      paidAmt = 0;
      status = 'pending';
      dueDate = daysFromNow(18);
    } else if (i % 5 === 3) {
      paidAmt = 0;
      status = 'overdue';
      dueDate = daysAgo(14);
    }

    const invRes = await client.query(
      `INSERT INTO fee_invoices (tenant_id, invoice_no, student_id, title, category, amount, paid_amount, due_date, status, academic_term)
       VALUES ($1, $2, $3, $4, 'Tuition', $5, $6, $7, $8, 'Term 2 (2026-27)')
       ON CONFLICT (tenant_id, invoice_no) DO UPDATE SET amount = EXCLUDED.amount
       RETURNING id`,
      [tenantId, invNo, s.id, 'Quarterly Tuition Fee — Term 2', baseAmt, paidAmt, dueDate, status]
    );

    if (paidAmt > 0) {
      const receiptNo = `RCP-${cfg.code}-${String(i + 1).padStart(4, '0')}`;
      const mode = paymentModes[(i + cfg.seedOffset) % paymentModes.length];
      await client.query(
        `INSERT INTO fee_payments (tenant_id, receipt_no, invoice_id, student_id, amount, payment_mode, reference_no, paid_at, recorded_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW() - ($8 || ' days')::interval, $9)
         ON CONFLICT (tenant_id, receipt_no) DO NOTHING`,
        [tenantId, receiptNo, invRes.rows[0].id, s.id, paidAmt, mode, `${mode === 'UPI' ? 'UPI' : 'TXN'}${20260000 + i * 173}`, String((i % 9) + 1), adminUserId]
      );
    }
  }

  // Exams & Grades
  const existingExams = await client.query(`SELECT id, name, class_id, subject FROM exams WHERE tenant_id = $1`, [tenantId]);
  if (existingExams.rows.length === 0) {
    for (let eIdx = 0; eIdx < cfg.exams.length; eIdx++) {
      const e = cfg.exams[eIdx];
      const classId = classIds[e.classIdx % classIds.length];
      const examRes = await client.query(
        `INSERT INTO exams (tenant_id, name, term, class_id, subject, exam_date, max_marks, passing_marks)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [tenantId, e.name, e.term, classId, e.subject, e.date, e.maxMarks || 100, e.passMarks || 35]
      );
      const examId = examRes.rows[0].id;

      // Seed grades for completed exams
      if (e.seedGrades) {
        const classStudents = studentRows.filter((sr) => sr.classId === classId);
        for (const cs of classStudents) {
          const rawScore = 52 + ((cs.idx * 17 + eIdx * 23 + cfg.seedOffset * 7) % 46);
          const score = Math.min(rawScore, e.maxMarks || 100);
          const grade = computeGrade(score, e.maxMarks || 100);
          const remark = score >= 85 ? 'Excellent performance' : score >= 70 ? 'Consistent effort' : 'Can improve with practice';
          await client.query(
            `INSERT INTO exam_grades (tenant_id, exam_id, student_id, marks_obtained, grade_letter, remarks)
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (tenant_id, exam_id, student_id) DO NOTHING`,
            [tenantId, examId, cs.id, score, grade, remark]
          );
        }
      }
    }
  }
}

const TENANTS = [
  {
    name: 'Delhi Public Academy',
    code: 'DPA',
    subdomain: 'dpa',
    board: 'CBSE',
    city: 'Bengaluru',
    state: 'Karnataka',
    contactEmail: 'principal@dpa.edu.in',
    contactPhone: '+91 80 4123 9001',
    plan: 'growth',
    monthlyFeeInr: 14999,
    status: 'active',
    accentColor: '#0F766E',
    adminName: 'Ananya Deshmukh',
    adminEmail: 'admin@dpa.edu.in',
    tuitionAmount: 18500,
    seedOffset: 1,
    teachers: [
      { name: 'Dr. Rajesh Kulkarni', email: 'rajesh.k@dpa.edu.in', phone: '+91 98450 11223', department: 'Mathematics', subjects: ['Mathematics', 'Statistics'], qualification: 'Ph.D. Mathematics', salary: 72000, joiningDate: '2021-06-15' },
      { name: 'Meera Nair', email: 'meera.n@dpa.edu.in', phone: '+91 98450 22334', department: 'Science', subjects: ['Physics', 'Chemistry'], qualification: 'M.Sc. Physics, B.Ed', salary: 64000, joiningDate: '2022-04-01' },
      { name: 'Siddharth Rao', email: 'siddharth.r@dpa.edu.in', phone: '+91 98450 33445', department: 'English', subjects: ['English Literature', 'Grammar'], qualification: 'M.A. English, B.Ed', salary: 58000, joiningDate: '2020-07-10' },
      { name: 'Kavitha Subramanian', email: 'kavitha.s@dpa.edu.in', phone: '+91 98450 44556', department: 'Computer Science', subjects: ['Computer Science', 'Python'], qualification: 'M.Tech CSE', salary: 68000, joiningDate: '2023-01-12' },
      { name: 'Vikramaditya Joshi', email: 'vikram.j@dpa.edu.in', phone: '+91 98450 55667', department: 'Social Studies', subjects: ['History', 'Civics', 'Geography'], qualification: 'M.A. History, B.Ed', salary: 54000, joiningDate: '2019-06-20', status: 'on_leave' },
      { name: 'Priya Menon', email: 'priya.m@dpa.edu.in', phone: '+91 98450 66778', department: 'Languages', subjects: ['Hindi', 'Sanskrit'], qualification: 'M.A. Hindi, B.Ed', salary: 52000, joiningDate: '2022-08-05' },
    ],
    classes: [
      { name: 'Grade 8', section: 'A', room: 'B-201', capacity: 35 },
      { name: 'Grade 9', section: 'A', room: 'B-301', capacity: 35 },
      { name: 'Grade 10', section: 'A', room: 'B-401', capacity: 40 },
    ],
    students: [
      { name: 'Aarav Sharma', gender: 'Male', dob: '2012-03-14', classIdx: 0, guardian: 'Suresh Sharma', phone: '+91 99001 10001', email: 'suresh.sharma@mail.in', address: 'Indiranagar, Bengaluru' },
      { name: 'Diya Patel', gender: 'Female', dob: '2012-07-22', classIdx: 0, guardian: 'Nilesh Patel', phone: '+91 99001 10002', email: 'nilesh.patel@mail.in', address: 'Koramangala, Bengaluru' },
      { name: 'Rohan Iyer', gender: 'Male', dob: '2012-11-05', classIdx: 0, guardian: 'Venkat Iyer', phone: '+91 99001 10003', email: 'venkat.iyer@mail.in', address: 'HSR Layout, Bengaluru' },
      { name: 'Anvi Reddy', gender: 'Female', dob: '2012-01-19', classIdx: 0, guardian: 'Prakash Reddy', phone: '+91 99001 10004', email: 'prakash.r@mail.in', address: 'Bellandur, Bengaluru' },
      { name: 'Kabir Verma', gender: 'Male', dob: '2012-09-08', classIdx: 0, guardian: 'Amit Verma', phone: '+91 99001 10005', email: 'amit.verma@mail.in', address: 'Whitefield, Bengaluru' },
      { name: 'Ishita Banerjee', gender: 'Female', dob: '2011-04-12', classIdx: 1, guardian: 'Subir Banerjee', phone: '+91 99001 10006', email: 'subir.b@mail.in', address: 'Marathahalli, Bengaluru' },
      { name: 'Vivaan Gupta', gender: 'Male', dob: '2011-08-30', classIdx: 1, guardian: 'Rajiv Gupta', phone: '+91 99001 10007', email: 'rajiv.g@mail.in', address: 'JP Nagar, Bengaluru' },
      { name: 'Saanvi Hegde', gender: 'Female', dob: '2011-06-17', classIdx: 1, guardian: 'Mahesh Hegde', phone: '+91 99001 10008', email: 'mahesh.h@mail.in', address: 'Jayanagar, Bengaluru' },
      { name: 'Arjun Malhotra', gender: 'Male', dob: '2011-12-03', classIdx: 1, guardian: 'Deepak Malhotra', phone: '+91 99001 10009', email: 'deepak.m@mail.in', address: 'BTM Layout, Bengaluru' },
      { name: 'Myra Krishnan', gender: 'Female', dob: '2011-02-26', classIdx: 1, guardian: 'Ramesh Krishnan', phone: '+91 99001 10010', email: 'ramesh.k@mail.in', address: 'Malleshwaram, Bengaluru' },
      { name: 'Reyansh Kapoor', gender: 'Male', dob: '2010-05-11', classIdx: 2, guardian: 'Manoj Kapoor', phone: '+91 99001 10011', email: 'manoj.k@mail.in', address: 'Sadashivanagar, Bengaluru' },
      { name: 'Zoya Khan', gender: 'Female', dob: '2010-10-29', classIdx: 2, guardian: 'Farhan Khan', phone: '+91 99001 10012', email: 'farhan.khan@mail.in', address: 'Frazer Town, Bengaluru' },
      { name: 'Aditya Shetty', gender: 'Male', dob: '2010-07-04', classIdx: 2, guardian: 'Harish Shetty', phone: '+91 99001 10013', email: 'harish.s@mail.in', address: 'Rajajinagar, Bengaluru' },
      { name: 'Nisha Bhat', gender: 'Female', dob: '2010-03-18', classIdx: 2, guardian: 'Ganesh Bhat', phone: '+91 99001 10014', email: 'ganesh.b@mail.in', address: 'Banashankari, Bengaluru' },
      { name: 'Dhruv Agarwal', gender: 'Male', dob: '2010-09-21', classIdx: 2, guardian: 'Pankaj Agarwal', phone: '+91 99001 10015', email: 'pankaj.a@mail.in', address: 'Electronic City, Bengaluru' },
    ],
    exams: [
      { name: 'Mid-Term Mathematics', term: 'Mid-Term 2026-27', classIdx: 2, subject: 'Mathematics', date: daysAgo(12), maxMarks: 100, passMarks: 35, seedGrades: true },
      { name: 'Mid-Term Science', term: 'Mid-Term 2026-27', classIdx: 2, subject: 'Science', date: daysAgo(10), maxMarks: 100, passMarks: 35, seedGrades: true },
      { name: 'Unit Test 2 — English', term: 'Term 2 (2026-27)', classIdx: 0, subject: 'English', date: daysAgo(5), maxMarks: 50, passMarks: 18, seedGrades: true },
      { name: 'Pre-Board Computer Science', term: 'Term 2 (2026-27)', classIdx: 2, subject: 'Computer Science', date: daysFromNow(14), maxMarks: 100, passMarks: 35, seedGrades: false },
    ],
  },
  {
    name: "St. Xavier's Convent School",
    code: 'SXC',
    subdomain: 'sxc',
    board: 'ICSE',
    city: 'Pune',
    state: 'Maharashtra',
    contactEmail: 'admin@sxc.edu.in',
    contactPhone: '+91 20 2612 4480',
    plan: 'enterprise',
    monthlyFeeInr: 24999,
    status: 'active',
    accentColor: '#1D4ED8',
    adminName: 'Fr. Thomas Dsouza',
    adminEmail: 'admin@sxc.edu.in',
    tuitionAmount: 22000,
    seedOffset: 4,
    teachers: [
      { name: 'Clara Fernandes', email: 'clara.f@sxc.edu.in', phone: '+91 98220 11001', department: 'English', subjects: ['English Literature', 'History'], qualification: 'M.A. Literature', salary: 69000, joiningDate: '2018-06-01' },
      { name: 'Sanjay Gokhale', email: 'sanjay.g@sxc.edu.in', phone: '+91 98220 11002', department: 'Mathematics', subjects: ['Mathematics'], qualification: 'M.Sc. Maths, B.Ed', salary: 71000, joiningDate: '2019-07-15' },
      { name: 'Neha Chavan', email: 'neha.c@sxc.edu.in', phone: '+91 98220 11003', department: 'Science', subjects: ['Biology', 'Chemistry'], qualification: 'M.Sc. Biotech', salary: 62000, joiningDate: '2021-04-10' },
      { name: 'Rohan Salunkhe', email: 'rohan.s@sxc.edu.in', phone: '+91 98220 11004', department: 'Computer Science', subjects: ['Java', 'Computer Applications'], qualification: 'MCA', salary: 65000, joiningDate: '2022-06-01' },
      { name: 'Sunita Sawant', email: 'sunita.s@sxc.edu.in', phone: '+91 98220 11005', department: 'Languages', subjects: ['Marathi', 'Hindi'], qualification: 'M.A. Marathi', salary: 53000, joiningDate: '2020-08-20' },
    ],
    classes: [
      { name: 'Grade 7', section: 'A', room: 'St-102', capacity: 36 },
      { name: 'Grade 10', section: 'B', room: 'St-204', capacity: 36 },
    ],
    students: [
      { name: 'Aryan Bhosale', gender: 'Male', dob: '2013-02-10', classIdx: 0, guardian: 'Vikram Bhosale', phone: '+91 98500 20001', email: 'vikram.b@mail.in', address: 'Koregaon Park, Pune' },
      { name: 'Riya Kadam', gender: 'Female', dob: '2013-05-15', classIdx: 0, guardian: 'Sandeep Kadam', phone: '+91 98500 20002', email: 'sandeep.k@mail.in', address: 'Baner, Pune' },
      { name: 'Ethan Pinto', gender: 'Male', dob: '2013-09-21', classIdx: 0, guardian: 'Mark Pinto', phone: '+91 98500 20003', email: 'mark.pinto@mail.in', address: 'Camp, Pune' },
      { name: 'Tanvi Pawar', gender: 'Female', dob: '2013-11-12', classIdx: 0, guardian: 'Nitin Pawar', phone: '+91 98500 20004', email: 'nitin.p@mail.in', address: 'Kothrud, Pune' },
      { name: 'Devansh Sane', gender: 'Male', dob: '2013-04-03', classIdx: 0, guardian: 'Milind Sane', phone: '+91 98500 20005', email: 'milind.s@mail.in', address: 'Aundh, Pune' },
      { name: 'Chloe Vaz', gender: 'Female', dob: '2010-01-24', classIdx: 1, guardian: 'Kevin Vaz', phone: '+91 98500 20006', email: 'kevin.vaz@mail.in', address: 'Viman Nagar, Pune' },
      { name: 'Omkar Jadhav', gender: 'Male', dob: '2010-06-18', classIdx: 1, guardian: 'Ashok Jadhav', phone: '+91 98500 20007', email: 'ashok.j@mail.in', address: 'Wakad, Pune' },
      { name: 'Ira Kulkarni', gender: 'Female', dob: '2010-08-09', classIdx: 1, guardian: 'Prasad Kulkarni', phone: '+91 98500 20008', email: 'prasad.k@mail.in', address: 'Deccan, Pune' },
      { name: 'Samir Shaikh', gender: 'Male', dob: '2010-12-14', classIdx: 1, guardian: 'Imran Shaikh', phone: '+91 98500 20009', email: 'imran.s@mail.in', address: 'Kalyani Nagar, Pune' },
      { name: 'Shruti Patil', gender: 'Female', dob: '2010-03-27', classIdx: 1, guardian: 'Rajendra Patil', phone: '+91 98500 20010', email: 'rajendra.p@mail.in', address: 'Hadapsar, Pune' },
    ],
    exams: [
      { name: 'ICSE Mock Mathematics', term: 'Term 2 (2026-27)', classIdx: 1, subject: 'Mathematics', date: daysAgo(9), maxMarks: 100, passMarks: 40, seedGrades: true },
      { name: 'English Literature Assessment', term: 'Term 2 (2026-27)', classIdx: 0, subject: 'English', date: daysAgo(4), maxMarks: 80, passMarks: 32, seedGrades: true },
    ],
  },
  {
    name: 'Green Valley International',
    code: 'GVI',
    subdomain: 'gvi',
    board: 'State Board',
    city: 'Hyderabad',
    state: 'Telangana',
    contactEmail: 'office@gvi.edu.in',
    contactPhone: '+91 40 2355 7711',
    plan: 'trial',
    monthlyFeeInr: 0,
    status: 'trial',
    accentColor: '#B45309',
    adminName: 'Srinivas Rao',
    adminEmail: 'admin@gvi.edu.in',
    tuitionAmount: 12000,
    seedOffset: 7,
    teachers: [
      { name: 'Lakshmi Devi', email: 'lakshmi.d@gvi.edu.in', phone: '+91 98490 33001', department: 'Mathematics', subjects: ['Mathematics'], qualification: 'M.Sc. Maths', salary: 48000, joiningDate: '2024-06-01' },
      { name: 'Karthik Reddy', email: 'karthik.r@gvi.edu.in', phone: '+91 98490 33002', department: 'Science', subjects: ['General Science', 'Physics'], qualification: 'M.Sc. Physics', salary: 46000, joiningDate: '2024-07-10' },
      { name: 'Swathi Naidu', email: 'swathi.n@gvi.edu.in', phone: '+91 98490 33003', department: 'English', subjects: ['English'], qualification: 'M.A. English', salary: 42000, joiningDate: '2025-01-15' },
    ],
    classes: [
      { name: 'Grade 6', section: 'A', room: 'G-101', capacity: 30 },
      { name: 'Grade 8', section: 'B', room: 'G-202', capacity: 30 },
    ],
    students: [
      { name: 'Sai Charan', gender: 'Male', dob: '2014-05-12', classIdx: 0, guardian: 'Venkatesh G.', phone: '+91 90001 40001', email: 'venkatesh@mail.in', address: 'Gachibowli, Hyderabad' },
      { name: 'Harshitha V.', gender: 'Female', dob: '2014-09-01', classIdx: 0, guardian: 'Ramesh V.', phone: '+91 90001 40002', email: 'ramesh.v@mail.in', address: 'Madhapur, Hyderabad' },
      { name: 'Pranav N.', gender: 'Male', dob: '2014-11-23', classIdx: 0, guardian: 'Suresh N.', phone: '+91 90001 40003', email: 'suresh.n@mail.in', address: 'Kondapur, Hyderabad' },
      { name: 'Keerthi M.', gender: 'Female', dob: '2012-04-16', classIdx: 1, guardian: 'Mohan M.', phone: '+91 90001 40004', email: 'mohan.m@mail.in', address: 'Kukatpally, Hyderabad' },
      { name: 'Nikhil P.', gender: 'Male', dob: '2012-08-29', classIdx: 1, guardian: 'Raghu P.', phone: '+91 90001 40005', email: 'raghu.p@mail.in', address: 'Banjara Hills, Hyderabad' },
      { name: 'Spandana R.', gender: 'Female', dob: '2012-02-07', classIdx: 1, guardian: 'Srinivas R.', phone: '+91 90001 40006', email: 'srinivas.r@mail.in', address: 'Jubilee Hills, Hyderabad' },
    ],
    exams: [
      { name: 'Quarterly Science Test', term: 'Term 1 (2026-27)', classIdx: 1, subject: 'General Science', date: daysAgo(6), maxMarks: 50, passMarks: 18, seedGrades: true },
    ],
  },
];

async function main() {
  const client = new pg.Client({ connectionString: ADMIN_URL });
  await client.connect();
  console.log('Connected to PostgreSQL admin connection.');

  try {
    const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    await client.query(schemaSql);
    console.log('Schema & FORCE Row-Level Security (RLS) policies applied.');

    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.is_super_admin', 'true', true)`);

    // Seed Super Admin
    const superHash = await bcrypt.hash('Admin@123', 10);
    await client.query(
      `INSERT INTO users (tenant_id, full_name, email, password_hash, role)
       VALUES (NULL, 'Platform Super Admin', 'superadmin@cloudbase-erp.in', $1, 'super_admin')
       ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name`,
      [superHash]
    );

    // Seed Tenants
    for (const cfg of TENANTS) {
      const tenantRes = await client.query(
        `INSERT INTO tenants (name, code, subdomain, board, city, state, contact_email, contact_phone, plan, monthly_fee_inr, status, accent_color)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [cfg.name, cfg.code, cfg.subdomain, cfg.board, cfg.city, cfg.state, cfg.contactEmail, cfg.contactPhone, cfg.plan, cfg.monthlyFeeInr, cfg.status, cfg.accentColor]
      );
      await seedTenantData(client, tenantRes.rows[0].id, cfg);
      console.log(`Seeded tenant: ${cfg.name} (${cfg.code})`);
    }

    await client.query('COMMIT');
    console.log('Database initialization complete!');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Database initialization failed:', err);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}

main();
