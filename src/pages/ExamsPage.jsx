import React, { useEffect, useState } from 'react';
import { Award, FileText, Plus, Printer, Save } from 'lucide-react';
import { apiFetch } from '../api';
import { computeGradeLocal, formatDate } from '../format';
import { Modal } from '../components/UI';

export default function ExamsPage({ tenant, notify }) {
  const [exams, setExams] = useState([]);
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);

  const [createModal, setCreateModal] = useState(false);
  const [examForm, setExamForm] = useState({
    name: '', term: 'Term 2 (2026-27)', classId: '', subject: 'Mathematics',
    examDate: new Date().toISOString().slice(0, 10), maxMarks: 100, passingMarks: 35,
  });

  const [gradeModal, setGradeModal] = useState(null); // { exam, sheet }
  const [savingGrades, setSavingGrades] = useState(false);

  const [reportStudentId, setReportStudentId] = useState('');
  const [reportCard, setReportCard] = useState(null);

  async function loadAll() {
    try {
      const [eRes, cRes, sRes] = await Promise.all([
        apiFetch('/school/exams'),
        apiFetch('/school/classes'),
        apiFetch('/school/students'),
      ]);
      setExams(eRes.exams);
      setClasses(cRes.classes);
      setStudents(sRes.students);
      if (!examForm.classId && cRes.classes[0]) {
        setExamForm((f) => ({ ...f, classId: cRes.classes[0].id }));
      }
      if (!reportStudentId && sRes.students[0]) {
        setReportStudentId(sRes.students[0].id);
      }
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  useEffect(() => {
    loadAll();
  }, [tenant?.id]);

  async function handleCreateExam(e) {
    e.preventDefault();
    try {
      await apiFetch('/school/exams', {
        method: 'POST',
        body: JSON.stringify({
          ...examForm,
          maxMarks: Number(examForm.maxMarks),
          passingMarks: Number(examForm.passingMarks),
        }),
      });
      notify('Exam scheduled.');
      setCreateModal(false);
      setExamForm((f) => ({ ...f, name: '' }));
      loadAll();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function openMarksEntry(exam) {
    try {
      const data = await apiFetch(`/school/exams/${exam.id}/grades`);
      setGradeModal(data);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  function updateRow(studentId, field, value) {
    setGradeModal((prev) => ({
      ...prev,
      sheet: prev.sheet.map((r) => (r.student_id === studentId ? { ...r, [field]: value } : r)),
    }));
  }

  async function saveMarks() {
    setSavingGrades(true);
    try {
      const entries = gradeModal.sheet.filter((r) => r.marks_obtained !== '' && r.marks_obtained !== null);
      const res = await apiFetch(`/school/exams/${gradeModal.exam.id}/grades`, {
        method: 'POST',
        body: JSON.stringify({
          grades: entries.map((r) => ({
            studentId: r.student_id,
            marksObtained: Number(r.marks_obtained),
            remarks: r.remarks || '',
          })),
        }),
      });
      notify(`Saved grades for ${res.saved} student(s).`);
      setGradeModal(null);
      loadAll();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSavingGrades(false);
    }
  }

  async function openReportCard() {
    if (!reportStudentId) return;
    try {
      const data = await apiFetch(`/school/report-card/${reportStudentId}`);
      setReportCard(data);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Exams &amp; Grades</h2>
          <p>Schedule assessments, record marks with automatic grading, and generate printable report cards.</p>
        </div>
        <div className="header-actions">
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <select className="select" style={{ width: 200 }} value={reportStudentId} onChange={(e) => setReportStudentId(e.target.value)}>
              {students.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.admission_no})</option>)}
            </select>
            <button className="btn btn-secondary" onClick={openReportCard} disabled={!reportStudentId}>
              <FileText size={15} /> Report Card
            </button>
          </div>
          <button className="btn btn-primary" onClick={() => setCreateModal(true)}>
            <Plus size={16} /> Schedule Exam
          </button>
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Exam &amp; Subject</th>
                <th>Class</th>
                <th>Date</th>
                <th>Max / Pass</th>
                <th>Progress</th>
                <th>Avg Marks</th>
                <th style={{ textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {exams.map((e) => (
                <tr key={e.id}>
                  <td>
                    <div className="cell-primary">{e.name}</div>
                    <div className="cell-sub">{e.subject} · {e.term}</div>
                  </td>
                  <td>{e.class_name}</td>
                  <td className="tabular">{formatDate(e.exam_date)}</td>
                  <td className="tabular">{e.max_marks} / {e.passing_marks}</td>
                  <td className="tabular">{e.graded_count} / {e.student_count} graded</td>
                  <td className="tabular">
                    {e.avg_marks !== null ? (
                      <span className="badge badge-info"><Award size={12} /> {e.avg_marks} / {e.max_marks}</span>
                    ) : (
                      <span className="cell-sub">Pending</span>
                    )}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <button className="btn btn-primary btn-sm" onClick={() => openMarksEntry(e)}>Enter Marks</button>
                  </td>
                </tr>
              ))}
              {exams.length === 0 && <tr><td colSpan="7" className="empty-state">No exams scheduled yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {createModal && (
        <Modal
          title="Schedule New Exam"
          onClose={() => setCreateModal(false)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setCreateModal(false)}>Cancel</button>
              <button className="btn btn-primary" form="exam-form" type="submit">Create Exam</button>
            </>
          }
        >
          <form id="exam-form" onSubmit={handleCreateExam}>
            <div className="form-row">
              <div className="form-group">
                <label>Exam Title *</label>
                <input className="input" required placeholder="e.g. Unit Test 3 — Physics" value={examForm.name} onChange={(e) => setExamForm({ ...examForm, name: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Term</label>
                <input className="input" value={examForm.term} onChange={(e) => setExamForm({ ...examForm, term: e.target.value })} />
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Class *</label>
                <select className="select" required value={examForm.classId} onChange={(e) => setExamForm({ ...examForm, classId: e.target.value })}>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name} - {c.section}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Subject *</label>
                <input className="input" required value={examForm.subject} onChange={(e) => setExamForm({ ...examForm, subject: e.target.value })} />
              </div>
            </div>
            <div className="form-row-3">
              <div className="form-group">
                <label>Exam Date *</label>
                <input className="input" type="date" required value={examForm.examDate} onChange={(e) => setExamForm({ ...examForm, examDate: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Max Marks</label>
                <input className="input" type="number" min="1" required value={examForm.maxMarks} onChange={(e) => setExamForm({ ...examForm, maxMarks: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Passing Marks</label>
                <input className="input" type="number" min="0" required value={examForm.passingMarks} onChange={(e) => setExamForm({ ...examForm, passingMarks: e.target.value })} />
              </div>
            </div>
          </form>
        </Modal>
      )}

      {gradeModal && (
        <Modal
          title={`Marks Entry — ${gradeModal.exam.name} (${gradeModal.exam.class_name})`}
          wide
          onClose={() => setGradeModal(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setGradeModal(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={saveMarks} disabled={savingGrades}>
                <Save size={15} /> {savingGrades ? 'Saving...' : 'Save Grades'}
              </button>
            </>
          }
        >
          <div className="cell-sub" style={{ marginBottom: 12 }}>
            Subject: <strong>{gradeModal.exam.subject}</strong> · Max Marks: <strong>{gradeModal.exam.max_marks}</strong> · Passing: <strong>{gradeModal.exam.passing_marks}</strong>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Roll</th>
                  <th>Student</th>
                  <th style={{ width: 130 }}>Marks</th>
                  <th>Grade</th>
                  <th>Remarks</th>
                </tr>
              </thead>
              <tbody>
                {gradeModal.sheet.map((r) => {
                  const grade = computeGradeLocal(r.marks_obtained, gradeModal.exam.max_marks);
                  const passed = r.marks_obtained !== '' && Number(r.marks_obtained) >= gradeModal.exam.passing_marks;
                  return (
                    <tr key={r.student_id}>
                      <td className="mono">{r.roll_no ?? '—'}</td>
                      <td>
                        <div className="cell-primary">{r.full_name}</div>
                        <div className="cell-sub mono">{r.admission_no}</div>
                      </td>
                      <td>
                        <input
                          className="input tabular"
                          type="number"
                          min="0"
                          max={gradeModal.exam.max_marks}
                          step="0.5"
                          placeholder={`0-${gradeModal.exam.max_marks}`}
                          value={r.marks_obtained}
                          onChange={(e) => updateRow(r.student_id, 'marks_obtained', e.target.value)}
                        />
                      </td>
                      <td>
                        {r.marks_obtained !== '' ? (
                          <span className={`badge ${passed ? 'badge-success' : 'badge-danger'}`}>{grade}</span>
                        ) : '—'}
                      </td>
                      <td>
                        <input
                          className="input"
                          style={{ padding: '6px 9px', fontSize: 12.5 }}
                          placeholder="Teacher remark..."
                          value={r.remarks}
                          onChange={(e) => updateRow(r.student_id, 'remarks', e.target.value)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Modal>
      )}

      {reportCard && (
        <Modal
          title="Student Report Card"
          wide
          onClose={() => setReportCard(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setReportCard(null)}>Close</button>
              <button className="btn btn-primary" onClick={() => window.print()}>
                <Printer size={15} /> Print Report Card
              </button>
            </>
          }
        >
          <div className="print-sheet">
            <div className="print-sheet-header">
              <div>
                <h2 style={{ fontSize: 20 }}>{tenant?.name}</h2>
                <div className="cell-sub">{tenant?.board} · Academic Year {tenant?.academicYear} · {tenant?.city}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontWeight: 700, color: 'var(--tenant-accent)', letterSpacing: '0.06em', fontSize: 13 }}>PROGRESS REPORT</div>
                <div className="mono">{reportCard.student.admission_no}</div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 18, fontSize: 13.5 }}>
              <div><span className="cell-sub">Student</span><div style={{ fontWeight: 700 }}>{reportCard.student.full_name}</div></div>
              <div><span className="cell-sub">Class &amp; Roll</span><div>{reportCard.student.class_name || '—'} · Roll {reportCard.student.roll_no ?? '—'}</div></div>
              <div><span className="cell-sub">Guardian</span><div>{reportCard.student.guardian_name || '—'}</div></div>
            </div>

            <table className="data-table" style={{ border: '1px solid var(--border-subtle)', marginBottom: 18 }}>
              <thead>
                <tr>
                  <th>Exam / Subject</th>
                  <th>Date</th>
                  <th>Marks</th>
                  <th>Grade</th>
                  <th>Remarks</th>
                </tr>
              </thead>
              <tbody>
                {reportCard.subjects.map((sub, i) => (
                  <tr key={i}>
                    <td><div className="cell-primary">{sub.subject}</div><div className="cell-sub">{sub.exam_name}</div></td>
                    <td className="tabular">{formatDate(sub.exam_date)}</td>
                    <td className="tabular">{sub.marks_obtained} / {sub.max_marks}</td>
                    <td><span className="badge badge-info">{sub.grade_letter}</span></td>
                    <td>{sub.remarks || '—'}</td>
                  </tr>
                ))}
                {reportCard.subjects.length === 0 && (
                  <tr><td colSpan="5" className="empty-state">No graded exams found for this student yet.</td></tr>
                )}
              </tbody>
            </table>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', background: 'var(--bg-subtle)', borderRadius: 8 }}>
              <div>Total Score: <strong className="tabular">{reportCard.summary.totalObtained} / {reportCard.summary.totalMax}</strong></div>
              <div>Percentage: <strong className="tabular">{reportCard.summary.percentage}%</strong></div>
              <div>Overall Grade: <span className="badge badge-success" style={{ fontSize: 13 }}>{reportCard.summary.overallGrade}</span></div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
