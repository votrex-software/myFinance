import { z } from "zod";
import { formatAccountAmount } from "./accounts";
import { paymentMethods } from "./payments";
import { formatDateValue } from "./settings";

export const emailSnapshotSchema = z.object({
  contactName: z.string(),
  debtTitle: z.string(),
  debtType: z.enum(["RECEIVABLE", "PAYABLE"]),
  principal: z.string(),
  amount: z.string(),
  totalPaid: z.string(),
  remaining: z.string(),
  currency: z.string(),
  paymentDate: z.string(),
  paymentMethod: z.enum(["CASH", "BANK_TRANSFER", "MOBILE_WALLET", "OTHER"]),
  transactionId: z.string().optional().default(""),
  reference: z.string(),
  notes: z.string(),
  receiptNumber: z.string(),
  senderName: z.string(),
  replyTo: z.string(),
  from: z.string(),
  dateFormat: z.enum(["DD_MM_YYYY", "MM_DD_YYYY", "YYYY_MM_DD"]),
});
export type EmailSnapshot = z.infer<typeof emailSnapshotSchema>;

export function validFromAddress(value: string) {
  const match = /^(?:([^<>\r\n]+) <([^<>]+)>|([^<>\s]+))$/.exec(value);
  return !!match && z.email().safeParse(match[2] ?? match[3]).success;
}

export function senderFromAddress(value: string, displayName: string | null | undefined) {
  if (!displayName) return value;
  const match = /^(?:([^<>\r\n]+) <([^<>]+)>|([^<>\s]+))$/.exec(value);
  if (!match || !validFromAddress(value) || /[\r\n<>]/.test(displayName)) return "";
  const escaped = displayName.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `"${escaped}" <${match[2] ?? match[3]}>`;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] ?? character);
}

export function paymentReceiptEmail(data: EmailSnapshot) {
  const direction = data.debtType === "RECEIVABLE"
    ? "Your outstanding debt has been reduced by a payment received."
    : "The outstanding amount we owe you has been reduced by a payment made.";
  const values = [
    ["Receipt number", data.receiptNumber],
    ["Debt reference", data.debtTitle],
    ["Debt type", data.debtType === "RECEIVABLE" ? "Receivable" : "Payable"],
    ["Original principal", formatAccountAmount(data.principal, data.currency)],
    ["Payment amount", formatAccountAmount(data.amount, data.currency)],
    ["Total paid", formatAccountAmount(data.totalPaid, data.currency)],
    ["Remaining balance", formatAccountAmount(data.remaining, data.currency)],
    ["Payment date", formatDateValue(data.paymentDate, data.dateFormat)],
    ["Payment method", paymentMethods[data.paymentMethod]],
    ...(data.transactionId ? [["Transaction ID", data.transactionId]] : []),
    ...(data.reference ? [["Transaction reference", data.reference]] : []),
    ...(data.notes ? [["Notes", data.notes]] : []),
    ...(data.replyTo ? [["Reply to", data.replyTo]] : []),
  ];
  const subject = `Payment Receipt - ${data.receiptNumber}`;
  const text = [`MyFinance`, `Hello ${data.contactName},`, direction, ...values.map(([label, value]) => `${label}: ${value}`), `Thank you,`, data.senderName].join("\n");
  const rows = values.map(([label, value]) => `<tr><th align="left" style="padding:8px;vertical-align:top">${escapeHtml(label)}</th><td style="padding:8px">${escapeHtml(value).replace(/\n/g, "<br>")}</td></tr>`).join("");
  const html = `<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto;padding:20px"><h1>MyFinance</h1><p>Hello ${escapeHtml(data.contactName)},</p><p>${escapeHtml(direction)}</p><table style="width:100%;border-collapse:collapse">${rows}</table><p>Thank you,<br>${escapeHtml(data.senderName)}</p></div>`;
  return { subject, text, html };
}
