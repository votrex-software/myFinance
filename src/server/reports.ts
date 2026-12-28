import { Prisma, type PaymentMethod } from "../generated/prisma/client";
import type { ReportFilters } from "../lib/reports";
import { yangonDate } from "../lib/transactions";

export type ReportSummary = {
  lent: string; borrowed: string; receivableOutstanding: string; payableOutstanding: string;
  received: string; made: string; paidCount: string; overdueCount: string;
  receivableOverdue: string; payableOverdue: string; invalidCount: string;
};
export type ReportDebt = {
  id: string; contactId: string; contactName: string; title: string; debtType: string; currency: string;
  principal: string; paid: string; remaining: string; startDate: string; dueDate: string | null;
  status: string; daysOverdue: number | null;
};
export type ReportContact = {
  id: string; name: string; contactType: string; phoneNumber: string | null; email: string | null;
  address: string | null; lent: string; borrowed: string; receivableOutstanding: string;
  payableOutstanding: string; activeCount: string; paidCount: string;
};
export type ReportPayment = {
  id: string; debtId: string; contactId: string; contactName: string; title: string; debtType: string;
  amount: string; currency: string; paymentDate: string; paymentMethod: PaymentMethod; transactionId: string | null; referenceNumber: string | null;
};

function reportCte(userId: string, f: ReportFilters, today: string) {
  const from = f.from || null;
  const to = f.to || null;
  const contact = f.contact || null;
  const type = f.type || null;
  const status = f.status || null;
  const method = f.method || null;
  return Prisma.sql`
    WITH base AS (
      SELECT d.*, c."name" AS contact_name
      FROM "Debt" d JOIN "Contact" c ON c."id" = d."contactId" AND c."userId" = d."userId"
      WHERE d."userId" = ${userId}::uuid AND d."currency" = ${f.currency}
        AND (${contact}::uuid IS NULL OR d."contactId" = ${contact}::uuid)
        AND (${type}::text IS NULL OR d."debtType"::text = ${type}::text)
    ), payments AS (
      SELECT p."debtId", SUM(p."amount") AS paid,
        SUM(p."amount") FILTER (WHERE (${from}::date IS NULL OR p."paymentDate" >= ${from}::date)
          AND (${to}::date IS NULL OR p."paymentDate" <= ${to}::date)
          AND (${method}::text IS NULL OR p."paymentMethod"::text = ${method}::text)) AS period_paid,
        COUNT(*) FILTER (WHERE (${from}::date IS NULL OR p."paymentDate" >= ${from}::date)
          AND (${to}::date IS NULL OR p."paymentDate" <= ${to}::date)
          AND (${method}::text IS NULL OR p."paymentMethod"::text = ${method}::text)) AS matching_payments
      FROM "DebtPayment" p JOIN base d ON d."id" = p."debtId" AND d."userId" = p."userId"
      WHERE p."voidedAt" IS NULL GROUP BY p."debtId"
    ), balances AS (
      SELECT d.*, COALESCE(p.paid, 0) AS paid, COALESCE(p.period_paid, 0) AS period_paid,
        COALESCE(p.matching_payments, 0) AS matching_payments,
        d."principalAmount" - COALESCE(p.paid, 0) AS remaining,
        ((${from}::date IS NULL OR d."startDate" >= ${from}::date)
          AND (${to}::date IS NULL OR d."startDate" <= ${to}::date)) AS in_period
      FROM base d LEFT JOIN payments p ON p."debtId" = d."id"
    ), classified AS (
      SELECT *, CASE WHEN remaining = 0 THEN 'PAID'
        WHEN remaining > 0 AND "dueDate" < ${today}::date THEN 'OVERDUE'
        WHEN paid > 0 THEN 'PARTIALLY_PAID' ELSE 'ACTIVE' END AS current_status
      FROM balances
    ), selected AS (
      SELECT * FROM classified
      WHERE (${status}::text IS NULL OR current_status = ${status}::text)
        AND (${method}::text IS NULL OR matching_payments > 0)
    )
  `;
}

export async function reportSummary(tx: Prisma.TransactionClient, userId: string, f: ReportFilters, now = new Date()) {
  const rows = await tx.$queryRaw<ReportSummary[]>`${reportCte(userId, f, yangonDate(now))}
    SELECT
      COALESCE(SUM("principalAmount") FILTER (WHERE "debtType" = 'RECEIVABLE' AND in_period), 0)::text AS lent,
      COALESCE(SUM("principalAmount") FILTER (WHERE "debtType" = 'PAYABLE' AND in_period), 0)::text AS borrowed,
      COALESCE(SUM(remaining) FILTER (WHERE "debtType" = 'RECEIVABLE'), 0)::text AS "receivableOutstanding",
      COALESCE(SUM(remaining) FILTER (WHERE "debtType" = 'PAYABLE'), 0)::text AS "payableOutstanding",
      COALESCE(SUM(period_paid) FILTER (WHERE "debtType" = 'RECEIVABLE'), 0)::text AS received,
      COALESCE(SUM(period_paid) FILTER (WHERE "debtType" = 'PAYABLE'), 0)::text AS made,
      COALESCE(SUM(remaining) FILTER (WHERE "debtType" = 'RECEIVABLE' AND current_status = 'OVERDUE'), 0)::text AS "receivableOverdue",
      COALESCE(SUM(remaining) FILTER (WHERE "debtType" = 'PAYABLE' AND current_status = 'OVERDUE'), 0)::text AS "payableOverdue",
      COUNT(*) FILTER (WHERE current_status = 'PAID')::text AS "paidCount",
      COUNT(*) FILTER (WHERE current_status = 'OVERDUE')::text AS "overdueCount",
      COUNT(*) FILTER (WHERE remaining < 0 OR "interestType" <> 'NONE' OR "interestRate" IS NOT NULL)::text AS "invalidCount"
    FROM selected
  `;
  if (!rows[0] || rows[0].invalidCount !== "0") throw new Error("Invalid or unsupported debt balance in report.");
  return rows[0];
}

export async function reportDebts(tx: Prisma.TransactionClient, userId: string, f: ReportFilters, limit: number, offset = 0, overdueOnly = false, now = new Date()) {
  const today = yangonDate(now);
  return tx.$queryRaw<ReportDebt[]>`${reportCte(userId, f, today)}
    SELECT "id", "contactId", contact_name AS "contactName", title, "debtType"::text, currency,
      "principalAmount"::text AS principal, paid::text, remaining::text,
      "startDate"::text, "dueDate"::text, current_status AS status,
      CASE WHEN current_status = 'OVERDUE' THEN (${today}::date - "dueDate")::integer ELSE NULL END AS "daysOverdue"
    FROM selected WHERE (NOT ${overdueOnly}::boolean OR current_status = 'OVERDUE')
    ORDER BY "startDate" DESC, "id" LIMIT ${limit} OFFSET ${offset}
  `;
}

export async function reportContacts(tx: Prisma.TransactionClient, userId: string, f: ReportFilters, limit: number, offset = 0, now = new Date()) {
  const contact = f.contact || null;
  const restrictToDebts = !!(f.type || f.status || f.method);
  return tx.$queryRaw<ReportContact[]>`${reportCte(userId, f, yangonDate(now))}
    SELECT c."id", c."name", c."contactType"::text, c."phoneNumber", c."email", c."address",
      COALESCE(SUM(d."principalAmount") FILTER (WHERE d."debtType" = 'RECEIVABLE' AND d.in_period), 0)::text AS lent,
      COALESCE(SUM(d."principalAmount") FILTER (WHERE d."debtType" = 'PAYABLE' AND d.in_period), 0)::text AS borrowed,
      COALESCE(SUM(d.remaining) FILTER (WHERE d."debtType" = 'RECEIVABLE'), 0)::text AS "receivableOutstanding",
      COALESCE(SUM(d.remaining) FILTER (WHERE d."debtType" = 'PAYABLE'), 0)::text AS "payableOutstanding",
      COUNT(d."id") FILTER (WHERE d.remaining > 0)::text AS "activeCount",
      COUNT(d."id") FILTER (WHERE d.current_status = 'PAID')::text AS "paidCount"
    FROM "Contact" c LEFT JOIN selected d ON d."contactId" = c."id" AND d."userId" = c."userId"
    WHERE c."userId" = ${userId}::uuid AND (${contact}::uuid IS NULL OR c."id" = ${contact}::uuid)
      AND (NOT ${restrictToDebts}::boolean OR d."id" IS NOT NULL)
    GROUP BY c."id" ORDER BY c."name", c."id" LIMIT ${limit} OFFSET ${offset}
  `;
}

export async function reportPayments(tx: Prisma.TransactionClient, userId: string, f: ReportFilters, limit: number, offset = 0, now = new Date()) {
  const from = f.from || null;
  const to = f.to || null;
  const method = f.method || null;
  return tx.$queryRaw<ReportPayment[]>`${reportCte(userId, f, yangonDate(now))}
    SELECT p."id", d."id" AS "debtId", d."contactId", d.contact_name AS "contactName",
      d."title", d."debtType"::text, p."amount"::text, p."currency", p."paymentDate"::text,
      p."paymentMethod"::text, p."transactionId", p."referenceNumber"
    FROM "DebtPayment" p JOIN selected d ON d."id" = p."debtId" AND d."userId" = p."userId"
    WHERE p."voidedAt" IS NULL AND (${from}::date IS NULL OR p."paymentDate" >= ${from}::date)
      AND (${to}::date IS NULL OR p."paymentDate" <= ${to}::date)
      AND (${method}::text IS NULL OR p."paymentMethod"::text = ${method}::text)
    ORDER BY p."paymentDate" DESC, p."id" LIMIT ${limit} OFFSET ${offset}
  `;
}
