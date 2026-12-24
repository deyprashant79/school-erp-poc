import React, { useEffect, useState } from 'react';
import { CheckCheck, Save } from 'lucide-react';
import { apiFetch } from '../api';
import { KpiCard } from '../components/UI';

export default function AttendancePage({ tenant, notify }) {
  const [tab, setTab] = useState('mark');
  const [classes, setClasses] = useState([]);
  const [classId, setClassId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [sheet, setSheet] = useState([]);
  const [summary, setSummary] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch('/school/classes')
      .then((res) => {
        setClasses(res.classes);
        if (res.classes[0]) setClassId(res.classes[0].id);
      })
      .catch((err) => notify(err.message, 'error'));
  }, [tenant?.id]);

  useEffect(() => {
    if (!classId || !date || tab !== 'mark') return;
    apiFetch(`/school/attendance/sheet?classId=${classId}&date=${date}`)
      .then((res) => setSheet(res.sheet))
      .catch((err) => notify(err.message, 'error'));
  }, [classId, date, tab, tenant?.id]);

  useEffect(() => {
    if (tab !== 'summary') return;
    const qs = classId ? `?classId=${classId}` : '';
    apiFetch(`/school/attendance/summary${qs}`)
      .then((res) => setSummary(res.summary))
      .catch((err) => notify(err.message, 'error'));
  }, [tab, classId, tenant?.id]);

  function setStatus(studentId, status) {
    setSheet((prev) => prev.map((r) => (r.student_id === studentId ? { ...r, status } : r)));
  }

  function setRemark(studentId, remarks) {
    setSheet((prev) => prev.map((r) => (r.student_id === studentId ? { ...r, remarks } : r)));
  }

  function markAllPresent() {
    setSheet((prev) => prev.map((r) => ({ ...r, status: 'present' })));
  }

  async function saveSheet() {
    if (!sheet.length) return;
    setSaving(true);
    try {
      const res = await apiFetch('/school/attendance/save', {
        method: 'POST',
        body: JSON.stringify({
          classId,
          date,
          records: sheet.map((r) => ({
            studentId: r.student_id,
            status: r.status,
            remarks: r.remarks || '',
          })),
        }),
      });
      notify(`Saved attendance for ${res.saved} students.`);
      setSheet((prev) => prev.map((r) => ({ ...r, is_saved: true })));
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  const presentCnt = sheet.filter((r) => r.status === 'present').length;
  const lateCnt = sheet.filter((r) => r.status === 'late').length;
  const absentCnt = sheet.filter((r) => r.status === 'absent').length;
  const rate = sheet.length > 0 ? Math.round(((presentCnt + lateCnt) / sheet.length) * 100) : 0;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Attendance Tracker</h2>
          <p>Mark daily roll call by class and review student attendance percentages.</p>
        </div>
        {tab === 'mark' && (
          <div className="header-actions">
            <button className="btn btn-secondary" onClick={markAllPresent} disabled={!sheet.length}>
              <CheckCheck size={16} /> Mark All Present
            </button>
            <button className="btn btn-primary" onClick={saveSheet} disabled={saving || !sheet.length}>
              <Save size={16} /> {saving ? 'Saving...' : 'Save Attendance'}
            </button>
          </div>
        )}
      </div>

      <div className="tabs">
        <button className={`tab-btn ${tab === 'mark' ? 'active' : ''}`} onClick={() => setTab('mark')}>Daily Roll Call</button>
        <button className={`tab-btn ${tab === 'summary' ? 'active' : ''}`} onClick={() => setTab('summary')}>Attendance Summary</button>
      </div>

      {tab === 'mark' && (
        <>
          <div className="kpi-grid">
            <KpiCard label="Total Students" value={sheet.length} />
            <KpiCard label="Present" value={presentCnt} sub={`${rate}% attendance rate`} />
            <KpiCard label="Late Arrivals" value={lateCnt} />
            <KpiCard label="Absent" value={absentCnt} />
          </div>

          <div className="card">
            <div className="card-header">
              <div className="toolbar">
                <select className="select" style={{ width: 190 }} value={classId} onChange={(e) => setClassId(e.target.value)}>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name} - {c.section}</option>)}
                </select>
                <input className="input" style={{ width: 170 }} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
              <span className="cell-sub">{sheet.some((r) => r.is_saved) ? 'Existing record loaded' : 'Unsaved draft'}</span>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Roll</th>
                    <th>Student</th>
                    <th>Status</th>
                    <th>Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {sheet.map((r) => (
                    <tr key={r.student_id}>
                      <td className="mono">{r.roll_no ?? '—'}</td>
                      <td>
                        <div className="cell-primary">{r.full_name}</div>
                        <div className="cell-sub mono">{r.admission_no}</div>
                      </td>
                      <td>
                        <div className="status-group">
                          {['present', 'absent', 'late', 'excused'].map((st) => (
                            <button
                              key={st}
                              type="button"
                              className={`status-opt ${r.status === st ? `active ${st}` : ''}`}
                              onClick={() => setStatus(r.student_id, st)}
                            >
                              {st.charAt(0).toUpperCase() + st.slice(1)}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td>
                        <input
                          className="input"
                          style={{ padding: '6px 9px', fontSize: 12.5, maxWidth: 260 }}
                          placeholder="Optional note..."
                          value={r.remarks}
                          onChange={(e) => setRemark(r.student_id, e.target.value)}
                        />
                      </td>
                    </tr>
                  ))}
                  {sheet.length === 0 && (
                    <tr><td colSpan="4" className="empty-state">No active students in this class yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'summary' && (
        <div className="card">
          <div className="card-header">
            <h3>Cumulative Student Attendance</h3>
            <select className="select" style={{ width: 190 }} value={classId} onChange={(e) => setClassId(e.target.value)}>
              <option value="">All Classes</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name} - {c.section}</option>)}
            </select>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Class</th>
                  <th>Present</th>
                  <th>Late</th>
                  <th>Absent</th>
                  <th>Attendance %</th>
                </tr>
              </thead>
              <tbody>
                {summary.map((s) => (
                  <tr key={s.student_id}>
                    <td>
                      <div className="cell-primary">{s.full_name}</div>
                      <div className="cell-sub mono">{s.admission_no}</div>
                    </td>
                    <td>{s.class_name || '—'}</td>
                    <td className="tabular">{s.present_days}</td>
                    <td className="tabular">{s.late_days}</td>
                    <td className="tabular">{s.absent_days}</td>
                    <td style={{ minWidth: 160 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <strong className="tabular" style={{ width: 40, color: s.percentage < 75 ? '#B91C1C' : '#0F172A' }}>{s.percentage}%</strong>
                        <div className="progress-bar">
                          <div className="progress-fill" style={{ width: `${s.percentage}%`, background: s.percentage < 75 ? '#DC2626' : 'var(--tenant-accent)' }} />
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
                {summary.length === 0 && <tr><td colSpan="6" className="empty-state">No attendance summary available.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
