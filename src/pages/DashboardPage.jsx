import React, { useEffect, useState } from 'react';
import {
  CalendarCheck,
  ClipboardList,
  GraduationCap,
  IndianRupee,
  Receipt,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { apiFetch } from '../api';
import { formatDate, formatINR } from '../format';
import { KpiCard, StatusBadge } from '../components/UI';

export default function DashboardPage({ tenant, onNavigate, notify }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch('/school/dashboard')
      .then((res) => active && setData(res))
      .catch((err) => notify(err.message, 'error'))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [tenant?.id]);

  if (loading && !data) {
    return <div className="empty-state">Loading school dashboard...</div>;
  }

  const k = data?.kpis || {};
  const att = k.attendance || {};
  const collectionPct = k.total_billed > 0 ? Math.round((k.total_collected / k.total_billed) * 100) : 0;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>{tenant?.name || 'School Dashboard'}</h2>
          <p>
            {tenant?.board} · Academic Year {tenant?.academicYear} · {tenant?.city}{tenant?.state ? `, ${tenant.state}` : ''}
          </p>
        </div>
      </div>

      <div className="quick-actions">
        <button className="quick-action-btn" onClick={() => onNavigate('students')}>
          <UserPlus size={17} style={{ color: 'var(--tenant-accent)' }} /> Manage Students
        </button>
        <button className="quick-action-btn" onClick={() => onNavigate('attendance')}>
          <CalendarCheck size={17} style={{ color: 'var(--tenant-accent)' }} /> Mark Attendance
        </button>
        <button className="quick-action-btn" onClick={() => onNavigate('fees')}>
          <Receipt size={17} style={{ color: 'var(--tenant-accent)' }} /> Collect Fees
        </button>
        <button className="quick-action-btn" onClick={() => onNavigate('exams')}>
          <ClipboardList size={17} style={{ color: 'var(--tenant-accent)' }} /> Enter Exam Marks
        </button>
      </div>

      <div className="kpi-grid">
        <KpiCard label="Active Students" value={k.active_students ?? 0} sub={`Across ${k.total_classes ?? 0} classes`} icon={GraduationCap} />
        <KpiCard label="Active Teachers" value={k.active_teachers ?? 0} sub="Faculty members" icon={Users} />
        <KpiCard
          label="Latest Attendance"
          value={`${att.rate ?? 0}%`}
          sub={att.date ? `${att.present + att.late}/${att.total} present on ${formatDate(att.date)}` : 'No attendance recorded yet'}
          icon={CalendarCheck}
        />
        <KpiCard
          label="Fees Collected"
          value={formatINR(k.total_collected)}
          sub={`${collectionPct}% of ${formatINR(k.total_billed)} billed`}
          icon={IndianRupee}
        />
      </div>

      <div className="two-col">
        <div className="card">
          <div className="card-header">
            <h3>7-Day Attendance Trend</h3>
          </div>
          <div className="card-body" style={{ height: 280 }}>
            {(data?.attendanceTrend || []).length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.attendanceTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="present" stackId="a" name="Present" fill="#0F766E" />
                  <Bar dataKey="late" stackId="a" name="Late" fill="#D97706" />
                  <Bar dataKey="absent" stackId="a" name="Absent" fill="#DC2626" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="empty-state">No attendance data yet. Mark attendance to see trends.</div>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3>Fee Invoice Breakdown</h3>
            <span className="cell-sub tabular">Pending: {formatINR(k.total_pending)}</span>
          </div>
          <div className="card-body" style={{ height: 280, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            {(data?.feeBreakdown || []).length > 0 ? (
              <>
                <div style={{ height: 190 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={data.feeBreakdown} dataKey="count" nameKey="name" innerRadius={50} outerRadius={78} paddingAngle={3}>
                        {data.feeBreakdown.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 14, flexWrap: 'wrap', fontSize: 12.5 }}>
                  {data.feeBreakdown.map((b) => (
                    <span key={b.name} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ width: 9, height: 9, borderRadius: '50%', background: b.color }} />
                      {b.name}: <strong>{b.count}</strong>
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <div className="empty-state">No fee invoices generated yet.</div>
            )}
          </div>
        </div>
      </div>

      <div className="two-col even">
        <div className="card">
          <div className="card-header">
            <h3>Recent Fee Payments</h3>
            <button className="btn btn-ghost btn-sm" onClick={() => onNavigate('fees')}>View All</button>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Mode</th>
                  <th style={{ textAlign: 'right' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {(data?.recentPayments || []).map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div className="cell-primary">{p.student_name}</div>
                      <div className="cell-sub mono">{p.receipt_no}</div>
                    </td>
                    <td><StatusBadge status="paid" /> <span className="cell-sub">{p.payment_mode}</span></td>
                    <td style={{ textAlign: 'right', fontWeight: 600 }} className="tabular">{formatINR(p.amount)}</td>
                  </tr>
                ))}
                {(data?.recentPayments || []).length === 0 && (
                  <tr><td colSpan="3" className="empty-state">No payments recorded yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3>Recent &amp; Upcoming Exams</h3>
            <button className="btn btn-ghost btn-sm" onClick={() => onNavigate('exams')}>View All</button>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Exam</th>
                  <th>Class</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {(data?.recentExams || []).map((e) => (
                  <tr key={e.id}>
                    <td>
                      <div className="cell-primary">{e.name}</div>
                      <div className="cell-sub">{e.subject} · {e.graded_count} graded</div>
                    </td>
                    <td>{e.class_name}</td>
                    <td className="tabular">{formatDate(e.exam_date)}</td>
                  </tr>
                ))}
                {(data?.recentExams || []).length === 0 && (
                  <tr><td colSpan="3" className="empty-state">No exams scheduled yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
