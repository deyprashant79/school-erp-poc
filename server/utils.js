export function computeGrade(marks, maxMarks) {
  if (!maxMarks || maxMarks <= 0) return 'E';
  const pct = (Number(marks) / Number(maxMarks)) * 100;
  if (pct >= 91) return 'A1';
  if (pct >= 81) return 'A2';
  if (pct >= 71) return 'B1';
  if (pct >= 61) return 'B2';
  if (pct >= 51) return 'C1';
  if (pct >= 41) return 'C2';
  if (pct >= 35) return 'D';
  return 'E';
}

export function computeInvoiceStatus(amount, paidAmount, dueDate) {
  const amt = Number(amount);
  const paid = Number(paidAmount);
  if (paid >= amt && amt > 0) return 'paid';
  if (paid > 0) return 'partial';
  const today = new Date().toISOString().slice(0, 10);
  const due = dueDate instanceof Date ? dueDate.toISOString().slice(0, 10) : String(dueDate).slice(0, 10);
  if (due < today) return 'overdue';
  return 'pending';
}

export const PLAN_FEES_INR = {
  trial: 0,
  starter: 6999,
  growth: 14999,
  enterprise: 24999,
};
