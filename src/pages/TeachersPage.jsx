import React, { useEffect, useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { apiFetch } from '../api';
import { formatDate, formatINR } from '../format';
import { Modal, StatusBadge } from '../components/UI';

const EMPTY_TEACHER = {
  fullName: '', email: '', phone: '', department: 'Mathematics',
  subjectsText: '', qualification: '', monthlySalaryInr: '', joiningDate: '', status: 'active',
};

export default function TeachersPage({ tenant, notify }) {
  const [tab, setTab] = useState('teachers');
  const [teachers, setTeachers] = useState([]);
  const [classes, setClasses] = useState([]);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');

  const [teacherModal, setTeacherModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_TEACHER);
  const [formError, setFormError] = useState('');

  const [classModal, setClassModal] = useState(false);
  const [classForm, setClassForm] = useState({ name: '', section: 'A', roomNumber: '', capacity: 40, classTeacherId: '' });

  async function loadAll() {
    try {
      const qs = new URLSearchParams();
      if (search) qs.set('search', search);
      if (deptFilter) qs.set('department', deptFilter);
      const [tRes, cRes] = await Promise.all([
        apiFetch(`/school/teachers?${qs.toString()}`),
        apiFetch('/school/classes'),
      ]);
      setTeachers(tRes.teachers);
      setClasses(cRes.classes);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  useEffect(() => {
    loadAll();
  }, [tenant?.id, deptFilter]);

  useEffect(() => {
    const t = setTimeout(loadAll, 240);
    return () => clearTimeout(t);
  }, [search]);

  function openAdd() {
    setEditing(null);
    setForm(EMPTY_TEACHER);
    setFormError('');
    setTeacherModal(true);
  }

  function openEdit(t) {
    setEditing(t);
    setForm({
      fullName: t.full_name,
      email: t.email,
      phone: t.phone || '',
      department: t.department,
      subjectsText: (t.subjects || []).join(', '),
      qualification: t.qualification || '',
      monthlySalaryInr: t.monthly_salary_inr ?? '',
      joiningDate: t.joining_date || '',
      status: t.status || 'active',
    });
    setFormError('');
    setTeacherModal(true);
  }

  async function handleSaveTeacher(e) {
    e.preventDefault();
    setFormError('');
    try {
      const payload = {
        fullName: form.fullName,
        email: form.email,
        phone: form.phone,
        department: form.department,
        subjects: form.subjectsText.split(',').map((s) => s.trim()).filter(Boolean),
        qualification: form.qualification,
        monthlySalaryInr: Number(form.monthlySalaryInr || 0),
        joiningDate: form.joiningDate || undefined,
        status: form.status,
      };
      if (editing) {
        await apiFetch(`/school/teachers/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        notify('Teacher updated.');
      } else {
        await apiFetch('/school/teachers', { method: 'POST', body: JSON.stringify(payload) });
        notify('Teacher added to faculty.');
      }
      setTeacherModal(false);
      loadAll();
    } catch (err) {
      setFormError(err.message);
    }
  }

  async function handleDeleteTeacher(t) {
    if (!window.confirm(`Remove teacher "${t.full_name}"?`)) return;
    try {
      await apiFetch(`/school/teachers/${t.id}`, { method: 'DELETE' });
      notify('Teacher removed.');
      loadAll();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function handleAddClass(e) {
    e.preventDefault();
    try {
      await apiFetch('/school/classes', {
        method: 'POST',
        body: JSON.stringify({
          ...classForm,
          capacity: Number(classForm.capacity || 40),
          classTeacherId: classForm.classTeacherId || null,
        }),
      });
      notify('Class created.');
      setClassModal(false);
      setClassForm({ name: '', section: 'A', roomNumber: '', capacity: 40, classTeacherId: '' });
      loadAll();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  const depts = [...new Set(teachers.map((t) => t.department).concat(['Mathematics', 'Science', 'English', 'Computer Science', 'Social Studies', 'Languages']))];

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Teachers &amp; Classes</h2>
          <p>Manage faculty profiles, subject assignments, salaries, and class sections.</p>
        </div>
        <div className="header-actions">
          {tab === 'teachers' ? (
            <button className="btn btn-primary" onClick={openAdd}><Plus size={16} /> Add Teacher</button>
          ) : (
            <button className="btn btn-primary" onClick={() => setClassModal(true)}><Plus size={16} /> Add Class</button>
          )}
        </div>
      </div>

      <div className="tabs">
        <button className={`tab-btn ${tab === 'teachers' ? 'active' : ''}`} onClick={() => setTab('teachers')}>Faculty ({teachers.length})</button>
        <button className={`tab-btn ${tab === 'classes' ? 'active' : ''}`} onClick={() => setTab('classes')}>Classes &amp; Sections ({classes.length})</button>
      </div>

      {tab === 'teachers' ? (
        <div className="card">
          <div className="card-header">
            <div className="toolbar" style={{ width: '100%' }}>
              <div className="search-box">
                <Search size={15} />
                <input className="input" placeholder="Search teacher name, email, ID..." value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              <select className="select" style={{ width: 180 }} value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
                <option value="">All Departments</option>
                {depts.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Teacher</th>
                  <th>Department &amp; Subjects</th>
                  <th>Qualification</th>
                  <th>Monthly Salary</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {teachers.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <div className="cell-primary">{t.full_name}</div>
                      <div className="cell-sub"><span className="mono">{t.employee_code}</span> · {t.email}</div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{t.department}</div>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 3 }}>
                        {(t.subjects || []).map((subj) => <span key={subj} className="badge badge-neutral">{subj}</span>)}
                      </div>
                    </td>
                    <td>
                      <div>{t.qualification || '—'}</div>
                      <div className="cell-sub">Joined {formatDate(t.joining_date)}</div>
                    </td>
                    <td className="tabular" style={{ fontWeight: 600 }}>{formatINR(t.monthly_salary_inr)}</td>
                    <td><StatusBadge status={t.status} /></td>
                    <td>
                      <div className="actions-cell">
                        <button className="icon-btn" onClick={() => openEdit(t)} title="Edit"><Pencil size={15} /></button>
                        <button className="icon-btn danger" onClick={() => handleDeleteTeacher(t)} title="Delete"><Trash2 size={15} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
                {teachers.length === 0 && (
                  <tr><td colSpan="6" className="empty-state">No teachers found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Class / Section</th>
                  <th>Class Teacher</th>
                  <th>Room</th>
                  <th>Enrollment</th>
                </tr>
              </thead>
              <tbody>
                {classes.map((c) => (
                  <tr key={c.id}>
                    <td><div className="cell-primary">{c.name} - {c.section}</div><div className="cell-sub">{c.academic_year}</div></td>
                    <td>{c.class_teacher_name || 'Unassigned'}</td>
                    <td className="mono">{c.room_number || '—'}</td>
                    <td className="tabular"><strong>{c.student_count}</strong> / {c.capacity}</td>
                  </tr>
                ))}
                {classes.length === 0 && <tr><td colSpan="4" className="empty-state">No classes created yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {teacherModal && (
        <Modal
          title={editing ? `Edit Teacher — ${editing.full_name}` : 'Add New Teacher'}
          onClose={() => setTeacherModal(false)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setTeacherModal(false)}>Cancel</button>
              <button className="btn btn-primary" form="teacher-form" type="submit">{editing ? 'Save Changes' : 'Add Teacher'}</button>
            </>
          }
        >
          {formError && <div className="alert alert-error">{formError}</div>}
          <form id="teacher-form" onSubmit={handleSaveTeacher}>
            <div className="form-row">
              <div className="form-group">
                <label>Full Name *</label>
                <input className="input" required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Email *</label>
                <input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Phone</label>
                <input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Department *</label>
                <input className="input" required value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
              </div>
            </div>
            <div className="form-group">
              <label>Subjects (comma-separated)</label>
              <input className="input" placeholder="Physics, Chemistry" value={form.subjectsText} onChange={(e) => setForm({ ...form, subjectsText: e.target.value })} />
            </div>
            <div className="form-row-3">
              <div className="form-group">
                <label>Qualification</label>
                <input className="input" placeholder="M.Sc., B.Ed" value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Salary (₹/mo)</label>
                <input className="input" type="number" min="0" value={form.monthlySalaryInr} onChange={(e) => setForm({ ...form, monthlySalaryInr: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Status</label>
                <select className="select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="active">Active</option>
                  <option value="on_leave">On Leave</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>
          </form>
        </Modal>
      )}

      {classModal && (
        <Modal
          title="Add Class / Section"
          onClose={() => setClassModal(false)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setClassModal(false)}>Cancel</button>
              <button className="btn btn-primary" form="class-form" type="submit">Create Class</button>
            </>
          }
        >
          <form id="class-form" onSubmit={handleAddClass}>
            <div className="form-row">
              <div className="form-group">
                <label>Class Name *</label>
                <input className="input" required placeholder="e.g. Grade 7" value={classForm.name} onChange={(e) => setClassForm({ ...classForm, name: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Section *</label>
                <input className="input" required placeholder="A" value={classForm.section} onChange={(e) => setClassForm({ ...classForm, section: e.target.value.toUpperCase() })} />
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Room Number</label>
                <input className="input" placeholder="B-104" value={classForm.roomNumber} onChange={(e) => setClassForm({ ...classForm, roomNumber: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Capacity</label>
                <input className="input" type="number" min="1" value={classForm.capacity} onChange={(e) => setClassForm({ ...classForm, capacity: e.target.value })} />
              </div>
            </div>
            <div className="form-group">
              <label>Class Teacher</label>
              <select className="select" value={classForm.classTeacherId} onChange={(e) => setClassForm({ ...classForm, classTeacherId: e.target.value })}>
                <option value="">Unassigned</option>
                {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name} ({t.department})</option>)}
              </select>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
