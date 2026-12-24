import React, { useState } from 'react';
import { Building2, Database, GraduationCap, Lock, ShieldCheck } from 'lucide-react';
import { apiFetch, setToken, setImpersonatedTenantId } from '../api';

const DEMO_ACCOUNTS = [
  { label: 'Super Admin', sub: 'Platform & Onboarding', email: 'superadmin@cloudbase-erp.in', pass: 'Admin@123' },
  { label: 'Delhi Public Academy', sub: 'CBSE · Bengaluru (Growth)', email: 'admin@dpa.edu.in', pass: 'School@123' },
  { label: "St. Xavier's Convent", sub: 'ICSE · Pune (Enterprise)', email: 'admin@sxc.edu.in', pass: 'School@123' },
  { label: 'Green Valley Intl.', sub: 'State Board · Hyd (Trial)', email: 'admin@gvi.edu.in', pass: 'School@123' },
];

export default function LoginPage({ onLoginSuccess }) {
  const [email, setEmail] = useState('superadmin@cloudbase-erp.in');
  const [password, setPassword] = useState('Admin@123');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      setImpersonatedTenantId(null);
      const data = await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setToken(data.token);
      onLoginSuccess(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(acc) {
    setEmail(acc.email);
    setPassword(acc.pass);
    setError('');
  }

  return (
    <div className="login-page">
      <div className="login-hero">
        <div className="brand-mark">
          <span className="brand-icon" style={{ background: '#0F766E' }}>
            <GraduationCap size={20} />
          </span>
          <span>CloudBase School ERP</span>
        </div>

        <div>
          <h1>One multi-tenant cloud platform for every school.</h1>
          <p>
            A full-stack Proof of Concept built on Node.js, React, and PostgreSQL 16 with
            enforced Row-Level Security (RLS) — ready to deploy on Google Cloud Run and Cloud SQL.
          </p>

          <div className="hero-points">
            <div className="hero-point">
              <ShieldCheck size={19} className="hero-point-icon" />
              <div>
                <strong>Database-Level Tenant Isolation</strong>
                <span>Shared PostgreSQL schema protected by FORCE Row-Level Security policies via a non-superuser role.</span>
              </div>
            </div>
            <div className="hero-point">
              <Building2 size={19} className="hero-point-icon" />
              <div>
                <strong>Instant School Onboarding</strong>
                <span>Provision a new school tenant, admin login, and starter classes in one atomic SQL transaction.</span>
              </div>
            </div>
            <div className="hero-point">
              <Database size={19} className="hero-point-icon" />
              <div>
                <strong>Complete ERP POC Modules</strong>
                <span>Students, teachers, attendance sheets, fee invoicing &amp; receipts, exams, grading, and report cards.</span>
              </div>
            </div>
          </div>
        </div>

        <div style={{ fontSize: 12, color: '#94A3B8' }}>
          PostgreSQL 16 · Multi-Tenant RLS · INR (₹) · Cloud Run Ready
        </div>
      </div>

      <div className="login-panel">
        <div className="login-card">
          <h2>Sign in to CloudBase ERP</h2>
          <p className="subtitle">Access the Super Admin console or an individual school workspace.</p>

          {error && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label htmlFor="login-email">Email Address</label>
              <input
                id="login-email"
                type="email"
                className="input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
              />
            </div>

            <div className="form-group">
              <label htmlFor="login-password">Password</label>
              <input
                id="login-password"
                type="password"
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
              />
            </div>

            <button type="submit" className="btn btn-primary btn-block" disabled={loading} id="login-submit">
              <Lock size={15} />
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="demo-accounts">
            <div className="demo-accounts-title">Quick-Fill Demo Accounts</div>
            <div className="demo-grid">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  className="demo-btn"
                  onClick={() => fillDemo(acc)}
                >
                  <strong>{acc.label}</strong>
                  <span>{acc.sub}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
