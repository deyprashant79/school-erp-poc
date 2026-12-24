import React, { useEffect, useState } from 'react';
import { Eye, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { apiFetch } from '../api';
import { formatDate, formatINR } from '../format';
import { Modal, StatusBadge } from '../components/UI';

const EMPTY_FORM = {
  fullName: '', gender: 'Male', dob: '', classId: '', rollNo: '',
  guardianName: '', guardianPhone: '', guardianEmail: '', address: '', status: 'active',
};

export default function StudentsPage({ tenant, notify }) {
  const [students, setStudents] = useState([]);
  const [classes, setClasses] = useState([]);
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [profile, setProfile] = useState(null);

  async function loadAll() {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search) qs.set('search', search);
      if (classFilter) qs.set('classId', classFilter);
      const [sRes, cRes] = await Promise.all([
        apiFetch(`/school/students?${qs.toString()}`),
        apiFetch('/school/classes'),
      ]);
      setStudents(sRes.students);
      setClasses(cRes.classes);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [tenant?.id, classFilter]);

  useEffect(() => {
    const t = setTimeout(loadAll, 240);
    return () => clearTimeout(t);
  }, [search]);

  function openAdd() {
    setEditing(null);
    setForm({ ...EMPTY_FORM, classId: classes[0]?.id || '' });
    setFormError('');
    setModalOpen(true);
  }

  function openEdit(s) {
    setEditing(s);
    setForm({
      fullName: s.full_name,
      gender: s.gender || 'Male',
      dob: s.dob || '',
      classId: s.class_id || '',
      rollNo: s.roll_no ?? '',
      guardianName: s.guardian_name || '',
      guardianPhone: s.guardian_phone || '',
      guardianEmail: s.guardian_email || '',
      address: s.address || '',
      status: s.status || 'active',
    });
    setFormError('');
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setFormError('');
    try {
      const payload = {
        ...form,
        dob: form.dob || null,
        classId: form.classId || null,
        rollNo: form.rollNo ? Number(form.rollNo) : null,
      };
      if (editing) {
        await apiFetch(`/school/students/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        notify('Student record updated.');
      } else {
        await apiFetch('/school/students', { method: 'POST', body: JSON.stringify(payload) });
        notify('New student admitted.');
      }
      setModalOpen(false);
      loadAll();
    } catch (err) {
      setFormError(err.message);
    }
  }

  async function handleDelete(s) {
    if (!window.confirm(`Remove student "${s.full_name}"?`)) return;
    try {
      await apiFetch(`/school/students/${s.id}`, { method: 'DELETE' });
      notify('Student removed.');
      loadAll();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function openProfile(id) {
    try {
      const data = await apiFetch(`/school/students/${id}`);
      setProfile(data);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Students Directory</h2>
          <p>Admissions, class assignments, attendance %, and fee dues — isolated to {tenant?.name}.</p>
        </div>
        <button className="btn btn-primary" onClick={openAdd}>
          <Plus size={16} /> Admit Student
        </button>
      </div>

      <div className="card">
        <div className="card-header">
          <div className="toolbar" style={{ width: '100%' }}>
            <div className="search-box">
              <Search size={15} />
              <input className="input" placeholder="Search name, admission no, guardian..." value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <select className="select" style={{ width: 170 }} value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
              <option value="">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name} - {c.section}</option>
              ))}
            </select>
            <span className="cell-sub" style={{ marginLeft: 'auto' }}>{students.length} students</span>
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Class</th>
                <th>Guardian</th>
                <th>Attendance</th>
                <th>Fee Due</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {students.map((s) => (
                <tr key={s.id}>
                  <td>
                    <div className="cell-primary">{s.full_name}</div>
                    <div className="cell-sub mono">{s.admission_no} · Roll {s.roll_no ?? '—'}</div>
                  </td>
                  <td>{s.class_name || 'Unassigned'}</td>
                  <td>
                    <div>{s.guardian_name || '—'}</div>
                    <div className="cell-sub">{s.guardian_phone}</div>
                  </td>
                  <td style={{ minWidth: 120 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="tabular" style={{ fontWeight: 600, width: 36 }}>{s.attendance_pct}%</span>
                      <div className="progress-bar">
                        <div className="progress-fill" style={{ width: `${s.attendance_pct}%`, background: s.attendance_pct < 75 ? '#DC2626' : 'var(--tenant-accent)' }} />
                      </div>
                    </div>
                  </td>
                  <td className="tabular" style={{ fontWeight: s.fee_due_inr > 0 ? 600 : 400, color: s.fee_due_inr > 0 ? '#B91C1C' : '#047857' }}>
                    {s.fee_due_inr > 0 ? formatINR(s.fee_due_inr) : 'Cleared'}
                  </td>
                  <td><StatusBadge status={s.status} /></td>
                  <td>
                    <div className="actions-cell">
                      <button className="icon-btn" title="View profile" onClick={() => openProfile(s.id)}><Eye size={15} /></button>
                      <button className="icon-btn" title="Edit" onClick={() => openEdit(s)}><Pencil size={15} /></button>
                      <button className="icon-btn danger" title="Delete" onClick={() => handleDelete(s)}><Trash2 size={15} /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && students.length === 0 && (
                <tr><td colSpan="7" className="empty-state"><strong>No students found</strong>Click "Admit Student" to add the first record.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <Modal
          title={editing ? `Edit Student — ${editing.full_name}` : 'Admit New Student'}
          onClose={() => setModalOpen(false)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
              <button className="btn btn-primary" type="submit" form="student-form">{editing ? 'Save Changes' : 'Admit Student'}</button>
            </>
          }
        >
          {formError && <div className="alert alert-error">{formError}</div>}
          <form id="student-form" onSubmit={handleSave}>
            <div className="form-row">
              <div className="form-group">
                <label>Full Name *</label>
                <input className="input" required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Gender</label>
                <select className="select" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>
            <div className="form-row-3">
              <div className="form-group">
                <label>Class / Section</label>
                <select className="select" value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })}>
                  <option value="">Select Class</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name} - {c.section}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Roll No</label>
                <input className="input" type="number" min="1" value={form.rollNo} onChange={(e) => setForm({ ...form, rollNo: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Date of Birth</label>
                <input className="input" type="date" value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} />
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Guardian Name</label>
                <input className="input" value={form.guardianName} onChange={(e) => setForm({ ...form, guardianName: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Guardian Phone</label>
                <input className="input" value={form.guardianPhone} onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })} />
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Guardian Email</label>
                <input className="input" type="email" value={form.guardianEmail} onChange={(e) => setForm({ ...form, guardianEmail: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Status</label>
                <select className="select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="graduated">Graduated</option>
                </select>
              </div>
            </div>
            <div className="form-group">
              <label>Address</label>
              <input className="input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}

      {profile && (
        <Modal
          title={`${profile.student.full_name} — Student Profile`}
          wide
          onClose={() => setProfile(null)}
          footer={<button className="btn btn-primary" onClick={() => setProfile(null)}>Close</button>}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
            <div>
              <div className="mono" style={{ color: 'var(--ink-muted)' }}>{profile.student.admission_no}</div>
              <div style={{ fontSize: 13.5, marginTop: 4 }}>
                {profile.student.class_name || 'Unassigned'} · Roll {profile.student.roll_no ?? '—'} · Guardian: <strong>{profile.student.guardian_name || '—'}</strong> ({profile.student.guardian_phone})
              </div>
              <div className="cell-sub">{profile.student.address}</div>
            </div>
            <StatusBadge status={profile.student.status} />
          </div>

          <div className="two-col even" style={{ marginBottom: 0 }}>
            <div className="card">
              <div className="card-header"><h3>Fee Invoices</h3></div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Invoice</th><th>Amount</th><th>Status</th></tr></thead>
                  <tbody>
                    {profile.invoices.map((i) => (
                      <tr key={i.id}>
                        <td><div className="cell-primary">{i.title}</div><div className="cell-sub mono">{i.invoice_no}</div></td>
                        <td className="tabular">{formatINR(i.paid_amount)} / {formatINR(i.amount)}</td>
                        <td><StatusBadge status={i.status} /></td>
                      </tr>
                    ))}
                    {profile.invoices.length === 0 && <tr><td colSpan="3" className="empty-state">No invoices.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card">
              <div className="card-header"><h3>Exam Grades</h3></div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Exam</th><th>Score</th><th>Grade</th></tr></thead>
                  <tbody>
                    {profile.grades.map((g, idx) => (
                      <tr key={idx}>
                        <td><div className="cell-primary">{g.exam_name}</div><div className="cell-sub">{g.subject}</div></td>
                        <td className="tabular">{g.marks_obtained} / {g.max_marks}</td>
                        <td><span className="badge badge-info">{g.grade_letter}</span></td>
                      </tr>
                    ))}
                    {profile.grades.length === 0 && <tr><td colSpan="3" className="empty-state">No grades yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {profile.attendance.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-secondary)', marginBottom: 8 }}>Recent Attendance</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {profile.attendance.map((a) => (
                  <span key={a.date} className={`badge ${a.status === 'present' ? 'badge-success' : a.status === 'absent' ? 'badge-danger' : a.status === 'late' ? 'badge-warning' : 'badge-info'}`}>
                    {formatDate(a.date).slice(0, 6)}: {a.status}
                  </span>
                ))}
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
