import React from 'react';
import { X } from 'lucide-react';

export function Modal({ title, onClose, wide = false, footer = null, children }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={`modal ${wide ? 'wide' : ''}`} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

export function StatusBadge({ status }) {
  const s = String(status || '').toLowerCase();
  const map = {
    active: 'badge-success',
    paid: 'badge-success',
    present: 'badge-success',
    trial: 'badge-warning',
    partial: 'badge-warning',
    late: 'badge-warning',
    on_leave: 'badge-warning',
    pending: 'badge-info',
    excused: 'badge-info',
    graduated: 'badge-info',
    suspended: 'badge-danger',
    overdue: 'badge-danger',
    absent: 'badge-danger',
    inactive: 'badge-neutral',
  };
  return <span className={`badge ${map[s] || 'badge-neutral'}`}>{String(status || '—').replace('_', ' ')}</span>;
}

export function KpiCard({ label, value, sub, icon: Icon }) {
  return (
    <div className="kpi-card">
      <div className="kpi-top">
        <span>{label}</span>
        {Icon && <Icon size={16} />}
      </div>
      <div className="kpi-value">{value}</div>
      {sub && <div className="kpi-sub">{sub}</div>}
    </div>
  );
}
