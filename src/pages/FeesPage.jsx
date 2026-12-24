import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, IndianRupee, Plus, Printer, Receipt, Search } from 'lucide-react';
import { apiFetch } from '../api';
import { formatDate, formatINR } from '../format';
import { KpiCard, Modal, StatusBadge } from '../components/UI';

export default function FeesPage({ tenant, notify }) {
  const [tab, setTab] = useState('invoices');
  const [data, setData] = useState({ invoices: [], totals: {}, payments: [] });
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');

  const [invModal, setInvModal] = useState(false);
  const [invForm, setInvForm] = useState({
    mode: 'class', studentId: '', classId: '', title: 'Term 3 Tuition Fee',
    category: 'Tuition', amount: 18500, dueDate: new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10),
    academicTerm: 'Term 3 (2026-27)',
  });

  const [payInvoice, setPayInvoice] = useState(null);
  const [payForm, setPayForm] = useState({ amount: '', paymentMode: 'UPI', referenceNo: '' });
  const [receipt, setReceipt] = useState(null);

  async function loadAll() {
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      if (search) qs.set('search', search);
      const [fRes, cRes, sRes] = await Promise.all([
        apiFetch(`/school/fees?${qs.toString()}`),
        apiFetch('/school/classes'),
        apiFetch('/school/students'),
      ]);
      setData(fRes);
      setClasses(cRes.classes);
      setStudents(sRes.students);
      if (!invForm.classId && cRes.classes[0]) {
        setInvForm((f) => ({ ...f, classId: cRes.classes[0].id }));
      }
      if (!invForm.studentId && sRes.students[0]) {
        setInvForm((f) => ({ ...f, studentId: sRes.students[0].id }));
      }
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  useEffect(() => {
    loadAll();
  }, [tenant?.id, statusFilter]);

  useEffect(() => {
    const t = setTimeout(loadAll, 240);
    return () => clearTimeout(t);
  }, [search]);

  async function handleCreateInvoice(e) {
    e.preventDefault();
    try {
      const res = await apiFetch('/school/fees/invoices', {
        method: 'POST',
        body: JSON.stringify({ ...invForm, amount: Number(invForm.amount) }),
      });
      notify(`Generated ${res.created} fee invoice(s).`);
      setInvModal(false);
      loadAll();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  function openPayModal(inv) {
    setPayInvoice(inv);
    setPayForm({ amount: String(inv.balance), paymentMode: 'UPI', referenceNo: '' });
  }

  async function handleRecordPayment(e) {
    e.preventDefault();
    try {
      const res = await apiFetch('/school/fees/payments', {
        method: 'POST',
        body: JSON.stringify({
          invoiceId: payInvoice.id,
          amount: Number(payForm.amount),
          paymentMode: payForm.paymentMode,
          referenceNo: payForm.referenceNo,
        }),
      });
      notify(`Payment recorded! Receipt ${res.payment.receipt_no}`);
      setReceipt({
        ...res.payment,
        student_name: payInvoice.student_name,
        admission_no: payInvoice.admission_no,
        invoice_no: payInvoice.invoice_no,
        invoice_title: payInvoice.title,
      });
      setPayInvoice(null);
      loadAll();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  const t = data.totals || {};

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Fee Management</h2>
          <p>Generate individual or class-wide invoices, collect payments, and print receipts (INR).</p>
        </div>
        <button className="btn btn-primary" onClick={() => setInvModal(true)}>
          <Plus size={16} /> Generate Invoices
        </button>
      </div>

      <div className="kpi-grid">
        <KpiCard label="Total Billed" value={formatINR(t.total_billed)} icon={Receipt} />
        <KpiCard label="Total Collected" value={formatINR(t.total_collected)} icon={CheckCircle2} />
        <KpiCard label="Pending Balance" value={formatINR(t.total_pending)} icon={IndianRupee} />
        <KpiCard label="Overdue Invoices" value={t.overdue_count ?? 0} icon={AlertCircle} />
      </div>

      <div className="tabs">
        <button className={`tab-btn ${tab === 'invoices' ? 'active' : ''}`} onClick={() => setTab('invoices')}>Invoices ({data.invoices.length})</button>
        <button className={`tab-btn ${tab === 'payments' ? 'active' : ''}`} onClick={() => setTab('payments')}>Payment Receipts ({data.payments.length})</button>
      </div>

      {tab === 'invoices' ? (
        <div className="card">
          <div className="card-header">
            <div className="toolbar" style={{ width: '100%' }}>
              <div className="search-box">
                <Search size={15} />
                <input className="input" placeholder="Search student, invoice no, title..." value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              <select className="select" style={{ width: 150 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="">All Status</option>
                <option value="overdue">Overdue</option>
                <option value="pending">Pending</option>
                <option value="partial">Partial</option>
                <option value="paid">Paid</option>
              </select>
            </div>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Student</th>
                  <th>Amount</th>
                  <th>Balance</th>
                  <th>Due Date</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td>
                      <div className="cell-primary">{inv.title}</div>
                      <div className="cell-sub mono">{inv.invoice_no} · {inv.category}</div>
                    </td>
                    <td>
                      <div className="cell-primary">{inv.student_name}</div>
                      <div className="cell-sub">{inv.class_name}</div>
                    </td>
                    <td className="tabular">{formatINR(inv.amount)}</td>
                    <td className="tabular" style={{ fontWeight: 600, color: inv.balance > 0 ? '#B91C1C' : '#047857' }}>
                      {inv.balance > 0 ? formatINR(inv.balance) : '₹0'}
                    </td>
                    <td className="tabular">{formatDate(inv.due_date)}</td>
                    <td><StatusBadge status={inv.status} /></td>
                    <td style={{ textAlign: 'right' }}>
                      {inv.balance > 0 ? (
                        <button className="btn btn-primary btn-sm" onClick={() => openPayModal(inv)}>Collect Fee</button>
                      ) : (
                        <span className="cell-sub">Settled</span>
                      )}
                    </td>
                  </tr>
                ))}
                {data.invoices.length === 0 && <tr><td colSpan="7" className="empty-state">No invoices found.</td></tr>}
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
                  <th>Receipt #</th>
                  <th>Student</th>
                  <th>Invoice</th>
                  <th>Mode &amp; Ref</th>
                  <th>Date</th>
                  <th style={{ textAlign: 'right' }}>Amount</th>
                  <th style={{ textAlign: 'right' }}>Print</th>
                </tr>
              </thead>
              <tbody>
                {data.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="mono">{p.receipt_no}</td>
                    <td><div className="cell-primary">{p.student_name}</div><div className="cell-sub mono">{p.admission_no}</div></td>
                    <td><div className="cell-primary">{p.invoice_title}</div><div className="cell-sub mono">{p.invoice_no}</div></td>
                    <td><div>{p.payment_mode}</div><div className="cell-sub mono">{p.reference_no}</div></td>
                    <td className="tabular">{formatDate(p.paid_at)}</td>
                    <td className="tabular" style={{ textAlign: 'right', fontWeight: 600 }}>{formatINR(p.amount)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button className="btn btn-secondary btn-sm" onClick={() => setReceipt(p)}>
                        <Printer size={13} /> Receipt
                      </button>
                    </td>
                  </tr>
                ))}
                {data.payments.length === 0 && <tr><td colSpan="7" className="empty-state">No receipts recorded yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {invModal && (
        <Modal
          title="Generate Fee Invoices"
          onClose={() => setInvModal(false)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setInvModal(false)}>Cancel</button>
              <button className="btn btn-primary" form="inv-form" type="submit">Generate</button>
            </>
          }
        >
          <form id="inv-form" onSubmit={handleCreateInvoice}>
            <div className="tabs" style={{ width: '100%' }}>
              <button type="button" className={`tab-btn ${invForm.mode === 'class' ? 'active' : ''}`} style={{ flex: 1 }} onClick={() => setInvForm({ ...invForm, mode: 'class' })}>Entire Class (Bulk)</button>
              <button type="button" className={`tab-btn ${invForm.mode === 'single' ? 'active' : ''}`} style={{ flex: 1 }} onClick={() => setInvForm({ ...invForm, mode: 'single' })}>Single Student</button>
            </div>
            {invForm.mode === 'class' ? (
              <div className="form-group">
                <label>Target Class *</label>
                <select className="select" value={invForm.classId} onChange={(e) => setInvForm({ ...invForm, classId: e.target.value })}>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name} - {c.section} ({c.student_count} students)</option>)}
                </select>
              </div>
            ) : (
              <div className="form-group">
                <label>Select Student *</label>
                <select className="select" value={invForm.studentId} onChange={(e) => setInvForm({ ...invForm, studentId: e.target.value })}>
                  {students.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.admission_no})</option>)}
                </select>
              </div>
            )}
            <div className="form-row">
              <div className="form-group">
                <label>Fee Title *</label>
                <input className="input" required value={invForm.title} onChange={(e) => setInvForm({ ...invForm, title: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Category</label>
                <select className="select" value={invForm.category} onChange={(e) => setInvForm({ ...invForm, category: e.target.value })}>
                  <option value="Tuition">Tuition</option>
                  <option value="Transport">Transport</option>
                  <option value="Exam Fee">Exam Fee</option>
                  <option value="Lab & Library">Lab &amp; Library</option>
                  <option value="Admission">Admission</option>
                </select>
              </div>
            </div>
            <div className="form-row-3">
              <div className="form-group">
                <label>Amount (₹) *</label>
                <input className="input" type="number" min="1" required value={invForm.amount} onChange={(e) => setInvForm({ ...invForm, amount: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Due Date *</label>
                <input className="input" type="date" required value={invForm.dueDate} onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Term</label>
                <input className="input" value={invForm.academicTerm} onChange={(e) => setInvForm({ ...invForm, academicTerm: e.target.value })} />
              </div>
            </div>
          </form>
        </Modal>
      )}

      {payInvoice && (
        <Modal
          title={`Collect Fee — ${payInvoice.student_name}`}
          onClose={() => setPayInvoice(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setPayInvoice(null)}>Cancel</button>
              <button className="btn btn-primary" form="pay-form" type="submit">Record Payment</button>
            </>
          }
        >
          <div className="alert alert-info">
            Invoice <span className="mono">{payInvoice.invoice_no}</span> · Remaining Balance: <strong className="tabular">{formatINR(payInvoice.balance)}</strong>
          </div>
          <form id="pay-form" onSubmit={handleRecordPayment}>
            <div className="form-row">
              <div className="form-group">
                <label>Amount Received (₹) *</label>
                <input className="input" type="number" min="1" max={payInvoice.balance} required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Payment Mode</label>
                <select className="select" value={payForm.paymentMode} onChange={(e) => setPayForm({ ...payForm, paymentMode: e.target.value })}>
                  <option value="UPI">UPI</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cash">Cash</option>
                  <option value="Card">Card</option>
                  <option value="Cheque">Cheque</option>
                </select>
              </div>
            </div>
            <div className="form-group">
              <label>Reference / Transaction ID</label>
              <input className="input mono" placeholder="e.g. UPI4290018273" value={payForm.referenceNo} onChange={(e) => setPayForm({ ...payForm, referenceNo: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}

      {receipt && (
        <Modal
          title="Payment Receipt"
          onClose={() => setReceipt(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setReceipt(null)}>Close</button>
              <button className="btn btn-primary" onClick={() => window.print()}>
                <Printer size={15} /> Print Receipt
              </button>
            </>
          }
        >
          <div className="print-sheet">
            <div className="print-sheet-header">
              <div>
                <h2 style={{ fontSize: 19 }}>{tenant?.name}</h2>
                <div className="cell-sub">{tenant?.board} · {tenant?.city}{tenant?.state ? `, ${tenant.state}` : ''}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontWeight: 700, fontSize: 13, letterSpacing: '0.06em', color: 'var(--tenant-accent)' }}>FEE RECEIPT</div>
                <div className="mono">{receipt.receipt_no}</div>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 18, fontSize: 13.5 }}>
              <div><span className="cell-sub">Student Name</span><div style={{ fontWeight: 600 }}>{receipt.student_name}</div></div>
              <div><span className="cell-sub">Admission No</span><div className="mono">{receipt.admission_no}</div></div>
              <div><span className="cell-sub">Invoice</span><div>{receipt.invoice_title} (<span className="mono">{receipt.invoice_no}</span>)</div></div>
              <div><span className="cell-sub">Date Paid</span><div>{formatDate(receipt.paid_at)}</div></div>
              <div><span className="cell-sub">Payment Mode</span><div>{receipt.payment_mode}</div></div>
              <div><span className="cell-sub">Reference No</span><div className="mono">{receipt.reference_no}</div></div>
            </div>
            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 600, fontSize: 14 }}>Amount Paid</span>
              <span className="kpi-value" style={{ fontSize: 24, color: 'var(--success)' }}>{formatINR(receipt.amount)}</span>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
