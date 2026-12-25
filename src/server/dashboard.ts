import type { Prisma } from "../generated/prisma/client";
import type { DashboardFilters } from "../lib/dashboard";
import { yangonDate, yangonDateBoundary } from "../lib/transactions";

export type DashboardSummary = {
  lent: string; borrowed: string; receivableOutstanding: string; payableOutstanding: string;
  received: string; made: string; receivableOverdue: string; payableOverdue: string;
  lentCount: string; borrowedCount: string; receivableOutstandingCount: string; payableOutstandingCount: string;
  paidCount: string; overdueCount: string; activeCount: string; partiallyPaidCount: string;
  invalidCount: string;
};
export type DashboardMonth = { month: string; lent: string; borrowed: string; received: string; made: string };
export type DashboardActivity = { kind: "created" | "payment" | "updated" | "due" | "paid"; debtId: string; paymentId: string | null; title: string; contactId: string; contactName: string; eventAt: Date; position: bigint };

const pageSize = 5;
const chartSize = 24;

export async function dashboardCurrencies(prisma: Prisma.TransactionClient, userId: string) {
  const rows = await prisma.debt.findMany({ where: { userId }, select: { currency: true }, distinct: ["currency"], orderBy: { currency: "asc" } });
  return [...new Set(["MMK", ...rows.map((row) => row.currency)])];
}

export async function dashboardSummary(prisma: Prisma.TransactionClient, userId: string, filters: DashboardFilters, now = new Date()) {
  const { from, to } = filters.range;
  const today = yangonDate(now);
  const rows = await prisma.$queryRaw<DashboardSummary[]>`
    WITH debts AS (
      SELECT * FROM "Debt" WHERE "userId" = ${userId}::uuid AND "currency" = ${filters.currency}
    ), payments AS (
      SELECT p."debtId", SUM(p."amount") AS paid,
        SUM(p."amount") FILTER (WHERE (${from}::date IS NULL OR p."paymentDate" >= ${from}::date)
          AND (${to}::date IS NULL OR p."paymentDate" <= ${to}::date)) AS period_paid
      FROM "DebtPayment" p JOIN debts d ON d."id" = p."debtId" AND d."userId" = p."userId"
      WHERE p."voidedAt" IS NULL GROUP BY p."debtId"
    ), balances AS (
      SELECT d.*, COALESCE(p.paid, 0) AS paid, COALESCE(p.period_paid, 0) AS period_paid,
        d."principalAmount" - COALESCE(p.paid, 0) AS remaining,
        ((${from}::date IS NULL OR d."startDate" >= ${from}::date)
          AND (${to}::date IS NULL OR d."startDate" <= ${to}::date)) AS in_period
      FROM debts d LEFT JOIN payments p ON p."debtId" = d."id"
    )
    SELECT
      COALESCE(SUM("principalAmount") FILTER (WHERE "debtType" = 'RECEIVABLE' AND in_period), 0)::text AS lent,
      COALESCE(SUM("principalAmount") FILTER (WHERE "debtType" = 'PAYABLE' AND in_period), 0)::text AS borrowed,
      COALESCE(SUM(remaining) FILTER (WHERE "debtType" = 'RECEIVABLE'), 0)::text AS "receivableOutstanding",
      COALESCE(SUM(remaining) FILTER (WHERE "debtType" = 'PAYABLE'), 0)::text AS "payableOutstanding",
      COALESCE(SUM(period_paid) FILTER (WHERE "debtType" = 'RECEIVABLE'), 0)::text AS received,
      COALESCE(SUM(period_paid) FILTER (WHERE "debtType" = 'PAYABLE'), 0)::text AS made,
      COALESCE(SUM(remaining) FILTER (WHERE "debtType" = 'RECEIVABLE' AND remaining > 0 AND "dueDate" < ${today}::date), 0)::text AS "receivableOverdue",
      COALESCE(SUM(remaining) FILTER (WHERE "debtType" = 'PAYABLE' AND remaining > 0 AND "dueDate" < ${today}::date), 0)::text AS "payableOverdue",
      COUNT(*) FILTER (WHERE "debtType" = 'RECEIVABLE' AND in_period)::text AS "lentCount",
      COUNT(*) FILTER (WHERE "debtType" = 'PAYABLE' AND in_period)::text AS "borrowedCount",
      COUNT(*) FILTER (WHERE "debtType" = 'RECEIVABLE' AND remaining > 0)::text AS "receivableOutstandingCount",
      COUNT(*) FILTER (WHERE "debtType" = 'PAYABLE' AND remaining > 0)::text AS "payableOutstandingCount",
      COUNT(*) FILTER (WHERE remaining = 0)::text AS "paidCount",
      COUNT(*) FILTER (WHERE remaining > 0 AND "dueDate" < ${today}::date)::text AS "overdueCount",
      COUNT(*) FILTER (WHERE remaining > 0 AND ("dueDate" IS NULL OR "dueDate" >= ${today}::date) AND paid = 0)::text AS "activeCount",
      COUNT(*) FILTER (WHERE remaining > 0 AND ("dueDate" IS NULL OR "dueDate" >= ${today}::date) AND paid > 0)::text AS "partiallyPaidCount",
      COUNT(*) FILTER (WHERE remaining < 0 OR "interestType" <> 'NONE' OR "interestRate" IS NOT NULL)::text AS "invalidCount"
    FROM balances
  `;
  if (!rows[0] || rows[0].invalidCount !== "0") throw new Error("Invalid or unsupported debt balance in dashboard.");
  return rows[0];
}

export async function dashboardMonths(prisma: Prisma.TransactionClient, userId: string, filters: DashboardFilters) {
  const { from, to } = filters.range;
  const offset = (filters.chartPage - 1) * chartSize;
  const rows = await prisma.$queryRaw<DashboardMonth[]>`
    WITH debts AS (
      SELECT "id", "userId", "startDate", "principalAmount", "debtType"
      FROM "Debt" WHERE "userId" = ${userId}::uuid AND "currency" = ${filters.currency}
    ), events AS (
      SELECT d."startDate" AS event_date, d."debtType", d."principalAmount" AS amount, 'DEBT' AS kind
      FROM debts d
      WHERE (${from}::date IS NULL OR d."startDate" >= ${from}::date) AND (${to}::date IS NULL OR d."startDate" <= ${to}::date)
      UNION ALL
      SELECT p."paymentDate", d."debtType", p."amount", 'PAYMENT'
      FROM "DebtPayment" p JOIN debts d ON d."id" = p."debtId" AND d."userId" = p."userId"
      WHERE p."voidedAt" IS NULL AND (${from}::date IS NULL OR p."paymentDate" >= ${from}::date)
        AND (${to}::date IS NULL OR p."paymentDate" <= ${to}::date)
    )
    SELECT to_char(event_date, 'YYYY-MM') AS month,
      COALESCE(SUM(amount) FILTER (WHERE kind = 'DEBT' AND "debtType" = 'RECEIVABLE'), 0)::text AS lent,
      COALESCE(SUM(amount) FILTER (WHERE kind = 'DEBT' AND "debtType" = 'PAYABLE'), 0)::text AS borrowed,
      COALESCE(SUM(amount) FILTER (WHERE kind = 'PAYMENT' AND "debtType" = 'RECEIVABLE'), 0)::text AS received,
      COALESCE(SUM(amount) FILTER (WHERE kind = 'PAYMENT' AND "debtType" = 'PAYABLE'), 0)::text AS made
    FROM events GROUP BY to_char(event_date, 'YYYY-MM')
    ORDER BY month DESC LIMIT ${chartSize + 1} OFFSET ${offset}
  `;
  return { rows: rows.slice(0, chartSize).reverse(), hasNext: rows.length > chartSize };
}

export async function dashboardActivities(prisma: Prisma.TransactionClient, userId: string, filters: DashboardFilters, now = new Date()) {
  const { from, to } = filters.range;
  const fromAt = from ? yangonDateBoundary(from) : null;
  const untilAt = to ? yangonDateBoundary(to, true) : null;
  const today = yangonDate(now);
  const offset = (filters.activityPage - 1) * pageSize;
  const rows = await prisma.$queryRaw<DashboardActivity[]>`
    WITH debts AS (
      SELECT d.*, c."name" AS contact_name
      FROM "Debt" d JOIN "Contact" c ON c."id" = d."contactId" AND c."userId" = d."userId"
      WHERE d."userId" = ${userId}::uuid AND d."currency" = ${filters.currency}
    ), payments AS (
      SELECT p."debtId", SUM(p."amount") AS paid, MAX(p."updatedAt") AS last_change
      FROM "DebtPayment" p JOIN debts d ON d."id" = p."debtId" AND d."userId" = p."userId"
      WHERE p."voidedAt" IS NULL GROUP BY p."debtId"
    ), balances AS (
      SELECT d.*, d."principalAmount" - COALESCE(p.paid, 0) AS remaining, p.last_change
      FROM debts d LEFT JOIN payments p ON p."debtId" = d."id"
    ), events AS (
      SELECT 'created' AS kind, d."id" AS debt_id, NULL::uuid AS payment_id, d."title",
        d."contactId" AS contact_id, d.contact_name, d."createdAt" AS event_at FROM balances d
      UNION ALL
      SELECT 'updated', d."id", NULL::uuid, d."title", d."contactId", d.contact_name, d."updatedAt" FROM balances d
      UNION ALL
      SELECT 'payment', d."id", p."id", d."title", d."contactId", d.contact_name, p."createdAt"
      FROM "DebtPayment" p JOIN balances d ON d."id" = p."debtId" AND d."userId" = p."userId"
      WHERE p."voidedAt" IS NULL
      UNION ALL
      SELECT 'due', d."id", NULL::uuid, d."title", d."contactId", d.contact_name, d."dueDate"::timestamp AT TIME ZONE 'Asia/Yangon'
      FROM balances d WHERE d.remaining > 0 AND d."dueDate" >= ${today}::date
      UNION ALL
      SELECT 'paid', d."id", NULL::uuid, d."title", d."contactId", d.contact_name, d.last_change
      FROM balances d WHERE d.remaining = 0 AND d.last_change IS NOT NULL
    ), ranked AS (
      SELECT *, ROW_NUMBER() OVER (PARTITION BY kind ORDER BY
        CASE WHEN kind = 'due' THEN event_at END ASC,
        CASE WHEN kind <> 'due' THEN event_at END DESC, debt_id, payment_id NULLS FIRST) AS position
      FROM events
      WHERE kind = 'due' OR ((${fromAt}::timestamptz IS NULL OR event_at >= ${fromAt}::timestamptz)
        AND (${untilAt}::timestamptz IS NULL OR event_at < ${untilAt}::timestamptz))
    )
    SELECT kind, debt_id AS "debtId", payment_id AS "paymentId", title,
      contact_id AS "contactId", contact_name AS "contactName", event_at AS "eventAt", position
    FROM ranked WHERE position > ${offset}::integer AND position <= ${offset + pageSize + 1}::integer
    ORDER BY kind, position
  `;
  const kinds = ["created", "payment", "updated", "due", "paid"] as const;
  const groups = Object.fromEntries(kinds.map((kind) => [kind, rows.filter((row) => row.kind === kind)]));
  return {
    groups: {
      created: groups.created.slice(0, pageSize), payment: groups.payment.slice(0, pageSize),
      updated: groups.updated.slice(0, pageSize), due: groups.due.slice(0, pageSize), paid: groups.paid.slice(0, pageSize),
    },
    hasNext: kinds.some((kind) => groups[kind].length > pageSize),
  };
}
