import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CalendarCheck,
  ClipboardList,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  apiFetch,
  getImpersonatedTenantId,
  getToken,
  setImpersonatedTenantId,
  setToken,
} from './api';
import { initials } from './format';
import { Modal } from './components/UI';
import LoginPage from './pages/LoginPage';
import SuperAdminPage from './pages/SuperAdminPage';
import DashboardPage from './pages/DashboardPage';
import StudentsPage from './pages/StudentsPage';
import TeachersPage from './pages/TeachersPage';
import AttendancePage from './pages/AttendancePage';
import FeesPage from './pages/FeesPage';
import ExamsPage from './pages/ExamsPage';

const SCHOOL_NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'students', label: 'Students', icon: GraduationCap },
  { id: 'teachers', label: 'Teachers & Classes', icon: Users },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
  { id: 'fees', label: 'Fees & Receipts', icon: Receipt },
  { id: 'exams', label: 'Exams & Grades', icon: ClipboardList },
];

export default function App() {
  const [user, setUser] = useState(null);
  const [activeTenant, setActiveTenant] = useState(null);
  const [rlsInfo, setRlsInfo] = useState(null);
  const [booting, setBooting] = useState(true);
  const [view, setView] = useState('super-admin');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showRlsInfo, setShowRlsInfo] = useState(false);
  const [toasts, setToasts] = useState([]);

  function notify(message, type = 'success') {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3600);
  }

  // Apply active tenant accent token to root CSS variables
  useEffect(() => {
    const color = activeTenant?.accentColor || activeTenant?.accent_color || '#0F766E';
    document.documentElement.style.setProperty('--tenant-accent', color);
  }, [activeTenant]);

  async function restoreSession() {
    if (!getToken()) {
      setBooting(false);
      return;
    }
    try {
      const me = await apiFetch('/auth/me');
      setUser(me.user);
      const impId = getImpersonatedTenantId();
      if (me.user.role === 'super_admin' && impId) {
        const info = await apiFetch('/school/tenant-info');
        setActiveTenant(info.tenant);
        setRlsInfo(info.rlsContext);
        setView('dashboard');
      } else if (me.tenant) {
        setActiveTenant(me.tenant);
        const info = await apiFetch('/school/tenant-info');
        setRlsInfo(info.rlsContext);
        setView('dashboard');
      } else {
        setActiveTenant(null);
        setView('super-admin');
      }
    } catch {
      setToken(null);
      setImpersonatedTenantId(null);
    } finally {
      setBooting(false);
    }
  }

  useEffect(() => {
    restoreSession();
  }, []);

  async function handleLoginSuccess(data) {
    setUser(data.user);
    setImpersonatedTenantId(null);
    if (data.tenant) {
      setActiveTenant(data.tenant);
      setView('dashboard');
      try {
        const info = await apiFetch('/school/tenant-info');
        setRlsInfo(info.rlsContext);
      } catch { /* ignore */ }
    } else {
      setActiveTenant(null);
      setRlsInfo(null);
      setView('super-admin');
    }
  }

  async function handleEnterTenant(tenantRow) {
    setImpersonatedTenantId(tenantRow.id);
    try {
      const info = await apiFetch('/school/tenant-info');
      setActiveTenant(info.tenant);
      setRlsInfo(info.rlsContext);
      setView('dashboard');
      notify(`Switched into ${info.tenant.name} (${info.tenant.code}) workspace.`);
    } catch (err) {
      setImpersonatedTenantId(null);
      notify(err.message, 'error');
    }
  }

  function handleExitTenant() {
    setImpersonatedTenantId(null);
    setActiveTenant(null);
    setRlsInfo(null);
    setView('super-admin');
  }

  function handleLogout() {
    setToken(null);
    setImpersonatedTenantId(null);
    setUser(null);
    setActiveTenant(null);
    setRlsInfo(null);
    setView('super-admin');
  }

  if (booting) {
    return <div className="empty-state" style={{ marginTop: 120 }}>Initializing CloudBase School ERP...</div>;
  }

  if (!user) {
    return (
      <>
        <LoginPage onLoginSuccess={handleLoginSuccess} />
        <ToastStack toasts={toasts} />
      </>
    );
  }

  const isSuper = user.role === 'super_admin';
  const isImpersonating = isSuper && Boolean(activeTenant);
  const pageTitleMap = {
    'super-admin': 'Super Admin Console',
    dashboard: 'School Dashboard',
    students: 'Students',
    teachers: 'Teachers & Classes',
    attendance: 'Attendance',
    fees: 'Fees & Receipts',
    exams: 'Exams & Grades',
  };

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <div className="brand-mark">
            <span className="brand-icon">
              <GraduationCap size={19} />
            </span>
            <span>CloudBase ERP</span>
          </div>
          <button
            className="mobile-menu-btn"
            style={{ color: '#FFFFFF', borderColor: 'rgba(255,255,255,0.2)' }}
            onClick={() => setSidebarOpen(false)}
          >
            <X size={16} />
          </button>
        </div>

        <div className="sidebar-tenant-badge">
          <span className="badge-label">{activeTenant ? 'Active School Tenant' : 'Platform Mode'}</span>
          <span className="badge-name">{activeTenant ? activeTenant.name : 'All Tenants (Global)'}</span>
          <span className="badge-meta">
            {activeTenant ? `${activeTenant.code} · ${activeTenant.board} · ${activeTenant.plan}` : 'Super Admin Console'}
          </span>
        </div>

        <nav className="sidebar-nav">
          {isSuper && (
            <>
              <div className="nav-section-label">Platform</div>
              <button
                className={`nav-item ${view === 'super-admin' ? 'active' : ''}`}
                onClick={() => {
                  if (isImpersonating) handleExitTenant();
                  else setView('super-admin');
                  setSidebarOpen(false);
                }}
              >
                <Building2 size={17} /> Tenant Onboarding
              </button>
            </>
          )}

          {activeTenant && (
            <>
              <div className="nav-section-label">School Modules</div>
              {SCHOOL_NAV.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    className={`nav-item ${view === item.id ? 'active' : ''}`}
                    onClick={() => {
                      setView(item.id);
                      setSidebarOpen(false);
                    }}
                  >
                    <Icon size={17} /> {item.label}
                  </button>
                );
              })}
            </>
          )}
        </nav>

        <div className="sidebar-footer">
          <div className="user-chip">
            <span className="avatar">{initials(user.fullName)}</span>
            <div className="user-chip-meta">
              <strong>{user.fullName}</strong>
              <span>{user.email}</span>
            </div>
          </div>
          <button className="nav-item" onClick={handleLogout} style={{ padding: '8px 10px', color: '#FCA5A5' }}>
            <LogOut size={16} /> Sign Out
          </button>
        </div>
      </aside>

      <div className="main-area">
        {isImpersonating && (
          <div className="impersonation-banner">
            <span>
              <strong>Super Admin View:</strong> Inspecting tenant <strong>{activeTenant.name}</strong> (<span className="mono">{activeTenant.code}</span>) under strict PostgreSQL RLS isolation.
            </span>
            <button className="btn btn-secondary btn-sm" onClick={handleExitTenant}>
              <ArrowLeft size={14} /> Return to Super Admin
            </button>
          </div>
        )}

        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu-btn" onClick={() => setSidebarOpen(true)} aria-label="Open menu">
              <Menu size={18} />
            </button>
            <h1 className="topbar-title">{pageTitleMap[view] || 'CloudBase ERP'}</h1>
          </div>

          <div className="topbar-right">
            {activeTenant && (
              <button className="rls-pill" onClick={() => setShowRlsInfo(true)} title="Inspect active PostgreSQL RLS session context">
                <ShieldCheck size={14} />
                RLS Active · {activeTenant.code}
              </button>
            )}
          </div>
        </header>

        <main className="content">
          {view === 'super-admin' && isSuper && (
            <SuperAdminPage onEnterTenant={handleEnterTenant} notify={notify} />
          )}
          {view === 'dashboard' && activeTenant && (
            <DashboardPage tenant={activeTenant} onNavigate={setView} notify={notify} />
          )}
          {view === 'students' && activeTenant && (
            <StudentsPage tenant={activeTenant} notify={notify} />
          )}
          {view === 'teachers' && activeTenant && (
            <TeachersPage tenant={activeTenant} notify={notify} />
          )}
          {view === 'attendance' && activeTenant && (
            <AttendancePage tenant={activeTenant} notify={notify} />
          )}
          {view === 'fees' && activeTenant && (
            <FeesPage tenant={activeTenant} notify={notify} />
          )}
          {view === 'exams' && activeTenant && (
            <ExamsPage tenant={activeTenant} notify={notify} />
          )}
        </main>
      </div>

      {showRlsInfo && activeTenant && (
        <Modal
          title="Active PostgreSQL RLS Session Context"
          onClose={() => setShowRlsInfo(false)}
          footer={<button className="btn btn-primary" onClick={() => setShowRlsInfo(false)}>Close</button>}
        >
          <p style={{ marginTop: 0, color: 'var(--ink-secondary)' }}>
            Every API request for <strong>{activeTenant.name}</strong> executes inside a transaction scoped strictly via <code>SET LOCAL</code> using the non-superuser role <code>{rlsInfo?.db_role || 'erp_app'}</code>.
          </p>
          <div className="rls-box">
            {`db_role:                 ${rlsInfo?.db_role || 'erp_app'}\napp.is_super_admin:      ${rlsInfo?.is_super_admin || 'false'}\napp.current_tenant_id:   ${rlsInfo?.tenant_id || activeTenant.id}\n\n-- All queries automatically filtered by:\nUSING (is_app_super_admin() OR tenant_id = current_app_tenant_id())`}
          </div>
        </Modal>
      )}

      <ToastStack toasts={toasts} />
    </div>
  );
}

function ToastStack({ toasts }) {
  if (!toasts.length) return null;
  return (
    <div className="toast-stack">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.type}`}>{t.message}</div>
      ))}
    </div>
  );
}
