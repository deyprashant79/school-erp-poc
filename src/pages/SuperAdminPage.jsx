import React, { useEffect, useState } from 'react';
import {
  Building2,
  ExternalLink,
  GraduationCap,
  IndianRupee,
  Plus,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { apiFetch } from '../api';
import { formatINR } from '../format';
import { KpiCard, Modal, StatusBadge } from '../components/UI';

const PLAN_LABELS = { trial: 'Trial (₹0)', starter: 'Starter (₹6,999)', growth: 'Growth (₹14,999)', enterprise: 'Enterprise (₹24,999)' };
const ACCENT_PRESETS = ['#0F766E', '#1D4ED8', '#B45309', '#047857', '#BE123C', '#334155'];

export default function SuperAdminPage({ onEnterTenant, notify }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showOnboard, setShowOnboard] = useState(false);
  const [rlsModal, setRlsModal] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const [form, setForm] = useState({
    name: '',
    code: '',
    subdomain: '',
    board: 'CBSE',
    city: '',
    state: '',
    contactEmail: '',
    contactPhone: '',
    academicYear: '2026-27',
    plan: 'starter',
    accentColor: '#0F766E',
    adminName: '',
    adminEmail: '',
    adminPassword: 'Password@123',
    seedDefaultClasses: true,
  });

  async function loadOverview() {
    setLoading(true);
    try {
      const res = await apiFetch('/super-admin/overview');
      setData(res);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOverview();
  }, []);

  async function handleOnboard(e) {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      await apiFetch('/super-admin/tenants', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      notify(`Onboarded "${form.name}" successfully!`);
      setShowOnboard(false);
      setForm({
        name: '', code: '', subdomain: '', board: 'CBSE', city: '', state: '',
        contactEmail: '', contactPhone: '', academicYear: '2026-27', plan: 'starter',
        accentColor: '#0F766E', adminName: '', adminEmail: '', adminPassword: 'Password@123',
        seedDefaultClasses: true,
      });
      loadOverview();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function updateTenant(id, patch) {
    try {
      await apiFetch(`/super-admin/tenants/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      notify('School tenant updated.');
      loadOverview();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function inspectRLS(tenant) {
    try {
      const proof = await apiFetch(`/super-admin/rls-proof?tenantId=${tenant.id}`);
      setRlsModal({ tenant, proof });
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  const filtered = (data?.tenants || []).filter((t) => {
    const q = search.toLowerCase();
    const matchesQ = !q || t.name.toLowerCase().includes(q) || t.code.toLowerCase().includes(q) || t.city.toLowerCase().includes(q);
    const matchesS = !statusFilter || t.status === statusFilter;
    return matchesQ && matchesS;
  });

  if (loading && !data) {
    return <div className="empty-state">Loading platform overview...</div>;
  }

  const k = data?.kpis || {};

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Multi-Tenant Platform Console</h2>
          <p>Onboard schools, manage subscriptions, and verify PostgreSQL Row-Level Security isolation.</p>
        </div>
        <div className="header-actions">
          <button className="btn btn-primary" onClick={() => setShowOnboard(true)} id="onboard-school-btn">
            <Plus size={16} /> Onboard New School
          </button>
        </div>
      </div>

      <div className="kpi-grid">
        <KpiCard label="Total Schools (Tenants)" value={k.total_tenants ?? 0} sub={`${k.active_tenants ?? 0} active · ${k.trial_tenants ?? 0} trial`} icon={Building2} />
        <KpiCard label="Total Enrolled Students" value={k.total_students ?? 0} sub="Across all isolated tenants" icon={GraduationCap} />
        <KpiCard label="Total Faculty" value={k.total_teachers ?? 0} sub="Active & on-leave staff" icon={Users} />
        <KpiCard label="Platform MRR" value={formatINR(k.mrr_inr)} sub={`School fees collected: ${formatINR(k.total_fees_collected_inr)}`} icon={IndianRupee} />
      </div>

      <div className="two-col">
        <div className="card">
          <div className="card-header">
            <h3>Schools Directory</h3>
            <div className="toolbar">
              <div className="search-box">
                <Search size={15} />
                <input
                  className="input"
                  placeholder="Search school, code, city..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <select className="select" style={{ width: 130 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="">All Status</option>
                <option value="active">Active</option>
                <option value="trial">Trial</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>School Tenant</th>
                  <th>Plan</th>
                  <th>Students</th>
                  <th>Teachers</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: '50%',
                            background: t.accent_color || '#0F766E',
                            flexShrink: 0,
                          }}
                        />
                        <div>
                          <div className="cell-primary">{t.name}</div>
                          <div className="cell-sub">
                            <span className="mono">{t.code}</span> · {t.board} · {t.city || 'India'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <select
                        className="select"
                        style={{ padding: '4px 8px', fontSize: 12.5, width: 125 }}
                        value={t.plan}
                        onChange={(e) => updateTenant(t.id, { plan: e.target.value })}
                      >
                        <option value="trial">Trial</option>
                        <option value="starter">Starter</option>
                        <option value="growth">Growth</option>
                        <option value="enterprise">Enterprise</option>
                      </select>
                    </td>
                    <td className="tabular">{t.student_count}</td>
                    <td className="tabular">{t.teacher_count}</td>
                    <td><StatusBadge status={t.status} /></td>
                    <td>
                      <div className="actions-cell">
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => inspectRLS(t)}
                          title="Verify PostgreSQL RLS Isolation"
                        >
                          <ShieldCheck size={14} /> RLS
                        </button>
                        <button
                          className="btn btn-primary btn-sm"
                          onClick={() => onEnterTenant(t)}
                          title="Open this school's ERP workspace"
                        >
                          <ExternalLink size={13} /> Enter
                        </button>
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={() =>
                            updateTenant(t.id, {
                              status: t.status === 'suspended' ? 'active' : 'suspended',
                            })
                          }
                        >
                          {t.status === 'suspended' ? 'Activate' : 'Suspend'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan="6" className="empty-state">No schools match your filter.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3>Students per Tenant</h3>
          </div>
          <div className="card-body" style={{ height: 300 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.tenants || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="code" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="student_count" name="Students" fill="#0F766E" radius={[6, 6, 0, 0]} />
                <Bar dataKey="teacher_count" name="Teachers" fill="#1D4ED8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {showOnboard && (
        <Modal
          title="Onboard New School Tenant"
          wide
          onClose={() => setShowOnboard(false)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setShowOnboard(false)}>Cancel</button>
              <button className="btn btn-primary" form="onboard-form" type="submit" disabled={submitting}>
                {submitting ? 'Provisioning Tenant...' : 'Create School & Admin'}
              </button>
            </>
          }
        >
          {formError && <div className="alert alert-error">{formError}</div>}
          <form id="onboard-form" onSubmit={handleOnboard}>
            <div className="form-row">
              <div className="form-group">
                <label>School Name *</label>
                <input
                  className="input"
                  required
                  placeholder="e.g. National Public School"
                  value={form.name}
                  onChange={(e) => {
                    const name = e.target.value;
                    const autoSub = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20);
                    setForm((f) => ({ ...f, name, subdomain: f.subdomain || autoSub }));
                  }}
                />
              </div>
              <div className="form-group">
                <label>Short Code *</label>
                <input
                  className="input mono"
                  required
                  maxLength={10}
                  placeholder="NPS"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                />
              </div>
            </div>

            <div className="form-row-3">
              <div className="form-group">
                <label>Subdomain Slug *</label>
                <input
                  className="input mono"
                  required
                  placeholder="nps-blr"
                  value={form.subdomain}
                  onChange={(e) => setForm({ ...form, subdomain: e.target.value.toLowerCase() })}
                />
              </div>
              <div className="form-group">
                <label>Board / Curriculum</label>
                <select className="select" value={form.board} onChange={(e) => setForm({ ...form, board: e.target.value })}>
                  <option value="CBSE">CBSE</option>
                  <option value="ICSE">ICSE</option>
                  <option value="IB">IB</option>
                  <option value="State Board">State Board</option>
                </select>
              </div>
              <div className="form-group">
                <label>Subscription Plan</label>
                <select className="select" value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value })}>
                  {Object.entries(PLAN_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>{lbl}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label>City</label>
                <input className="input" placeholder="Mumbai" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
              </div>
              <div className="form-group">
                <label>State</label>
                <input className="input" placeholder="Maharashtra" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} />
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label>School Contact Email *</label>
                <input className="input" type="email" required placeholder="office@school.edu.in" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Contact Phone</label>
                <input className="input" placeholder="+91 98..." value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} />
              </div>
            </div>

            <div className="form-group">
              <label>Brand Accent Color</label>
              <div style={{ display: 'flex', gap: 8 }}>
                {ACCENT_PRESETS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setForm({ ...form, accentColor: c })}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: '50%',
                      background: c,
                      border: form.accentColor === c ? '3px solid #0F172A' : '2px solid transparent',
                      cursor: 'pointer',
                    }}
                    aria-label={`Color ${c}`}
                  />
                ))}
              </div>
            </div>

            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 14, marginTop: 6 }}>
              <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 10 }}>Initial School Administrator Account</div>
              <div className="form-row-3">
                <div className="form-group">
                  <label>Admin Name *</label>
                  <input className="input" required placeholder="Principal Name" value={form.adminName} onChange={(e) => setForm({ ...form, adminName: e.target.value })} />
                </div>
                <div className="form-group">
                  <label>Admin Email *</label>
                  <input className="input" type="email" required placeholder="admin@school.edu.in" value={form.adminEmail} onChange={(e) => setForm({ ...form, adminEmail: e.target.value })} />
                </div>
                <div className="form-group">
                  <label>Temp Password *</label>
                  <input className="input" required value={form.adminPassword} onChange={(e) => setForm({ ...form, adminPassword: e.target.value })} />
                </div>
              </div>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={form.seedDefaultClasses}
                onChange={(e) => setForm({ ...form, seedDefaultClasses: e.target.checked })}
              />
              Auto-create starter classes (Grade 8-A, Grade 9-A, Grade 10-A)
            </label>
          </form>
        </Modal>
      )}

      {rlsModal && (
        <Modal
          title={`PostgreSQL RLS Isolation Proof — ${rlsModal.tenant.name}`}
          wide
          onClose={() => setRlsModal(null)}
          footer={<button className="btn btn-primary" onClick={() => setRlsModal(null)}>Close</button>}
        >
          <div className="alert alert-info">
            Both queries below execute the exact same <code>SELECT COUNT(*) FROM &lt;table&gt;</code> with <strong>no WHERE clause</strong>. PostgreSQL automatically filters rows via <code>FORCE ROW LEVEL SECURITY</code> policies!
          </div>
          <div className="two-col even" style={{ marginBottom: 14 }}>
            <div className="card">
              <div className="card-header"><h3>Global DB (Super Admin Context)</h3></div>
              <div className="card-body">
                <div style={{ display: 'grid', gap: 8, fontSize: 13.5 }}>
                  <div>DB Role: <span className="mono">{rlsModal.proof.globalCounts.dbRole.current_user}</span> (superuser: <strong>{String(rlsModal.proof.globalCounts.dbRole.rolsuper)}</strong>)</div>
                  <div>Students: <strong className="tabular">{rlsModal.proof.globalCounts.students}</strong></div>
                  <div>Teachers: <strong className="tabular">{rlsModal.proof.globalCounts.teachers}</strong></div>
                  <div>Fee Invoices: <strong className="tabular">{rlsModal.proof.globalCounts.feeInvoices}</strong></div>
                  <div>Exams: <strong className="tabular">{rlsModal.proof.globalCounts.exams}</strong></div>
                </div>
              </div>
            </div>
            <div className="card">
              <div className="card-header"><h3>Tenant Scoped ({rlsModal.tenant.code})</h3></div>
              <div className="card-body">
                <div style={{ display: 'grid', gap: 8, fontSize: 13.5 }}>
                  <div><code>is_super_admin</code>: <strong>{rlsModal.proof.scopedCounts?.sessionContext.is_super_admin}</strong></div>
                  <div>Students visible: <strong className="tabular">{rlsModal.proof.scopedCounts?.students}</strong></div>
                  <div>Teachers visible: <strong className="tabular">{rlsModal.proof.scopedCounts?.teachers}</strong></div>
                  <div>Fee Invoices visible: <strong className="tabular">{rlsModal.proof.scopedCounts?.feeInvoices}</strong></div>
                  <div>Exams visible: <strong className="tabular">{rlsModal.proof.scopedCounts?.exams}</strong></div>
                </div>
              </div>
            </div>
          </div>
          <div className="rls-box">
            {`SET LOCAL app.is_super_admin = 'false';\nSET LOCAL app.current_tenant_id = '${rlsModal.tenant.id}';\nSELECT COUNT(*) FROM students; -- Returns ${rlsModal.proof.scopedCounts?.students} of ${rlsModal.proof.globalCounts.students} total rows!`}
          </div>
        </Modal>
      )}
    </div>
  );
}
