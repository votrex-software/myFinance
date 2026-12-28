import { formatAccountAmount } from "./accounts";
import { paymentMethods } from "./payments";
import type { ReportContact, ReportDebt, ReportPayment, ReportSummary } from "../server/reports";

export type ReportDocument = {
  title: string;
  headers: string[];
  rows: string[][];
  metrics: [string, string][];
};
export type ReportDataset =
  | { kind: "summary"; rows: [] }
  | { kind: "contacts"; rows: ReportContact[] }
  | { kind: "payments"; rows: ReportPayment[] }
  | { kind: "debts" | "overdue"; rows: ReportDebt[] };

export function reportMetrics(summary: ReportSummary, currency: string): [string, string][] {
  const amount = (value: string) => formatAccountAmount(value, currency);
  return [
    ["Total receivables (period principal)", amount(summary.lent)],
    ["Total payables (period principal)", amount(summary.borrowed)],
    ["Outstanding receivables (current)", amount(summary.receivableOutstanding)],
    ["Outstanding payables (current)", amount(summary.payableOutstanding)],
    ["Repayments received (period)", amount(summary.received)],
    ["Repayments made (period)", amount(summary.made)],
    ["Overdue receivables (current)", amount(summary.receivableOverdue)],
    ["Overdue payables (current)", amount(summary.payableOverdue)],
    ["Paid debts (current)", summary.paidCount],
    ["Overdue debts (current)", summary.overdueCount],
  ];
}

export function reportDocument(data: ReportDataset, summary: ReportSummary, currency: string): ReportDocument {
  const metrics = reportMetrics(summary, currency);
  const amount = (value: string) => formatAccountAmount(value, currency);
  if (data.kind === "summary") return { title: "Debt summary", headers: ["Metric", "Value"], rows: metrics, metrics };
  if (data.kind === "contacts") return {
    title: "Contact-wise debt report",
    headers: ["Contact", "Type", "Phone", "Email", "Address", "Lent (period)", "Borrowed (period)", "Receivable outstanding", "Payable outstanding", "Outstanding debts", "Paid debts"],
    rows: data.rows.map((r) => [r.name, r.contactType, r.phoneNumber ?? "", r.email ?? "", r.address ?? "", amount(r.lent), amount(r.borrowed), amount(r.receivableOutstanding), amount(r.payableOutstanding), r.activeCount, r.paidCount]),
    metrics,
  };
  if (data.kind === "payments") return {
    title: "Payment history",
    headers: ["Payment date", "Contact", "Debt", "Type", "Amount", "Method", "Transaction ID", "Reference"],
    rows: data.rows.map((r) => [r.paymentDate, r.contactName, r.title, r.debtType, amount(r.amount), paymentMethods[r.paymentMethod], r.transactionId ?? "", r.referenceNumber ?? ""]),
    metrics,
  };
  const debts = data.rows;
  if (data.kind === "overdue") return {
    title: "Overdue debts",
    headers: ["Contact", "Debt", "Type", "Principal", "Outstanding", "Due date", "Days overdue"],
    rows: debts.map((r) => [r.contactName, r.title, r.debtType, amount(r.principal), amount(r.remaining), r.dueDate ?? "", String(r.daysOverdue ?? "")]),
    metrics,
  };
  return {
    title: "Debt list",
    headers: ["Contact", "Debt", "Type", "Principal", "Paid", "Outstanding", "Currency", "Start date", "Due date", "Status"],
    rows: debts.map((r) => [r.contactName, r.title, r.debtType, amount(r.principal), amount(r.paid), amount(r.remaining), r.currency, r.startDate, r.dueDate ?? "", r.status]),
    metrics,
  };
}

export function csvCell(value: string) {
  const dangerous = /^[ \t\r\n\u00a0\u200b-\u200f\ufeff]*[\t\r\n]/u.test(value)
    || /^[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2060-\u206f\ufeff]*[=+\-@＝＋－＠]/u.test(value);
  const safe = dangerous ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function reportCsv(document: ReportDocument) {
  return `\ufeff${[document.headers, ...document.rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
