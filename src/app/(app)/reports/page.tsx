import Link from "next/link";
import { Suspense } from "react";
import { Prisma } from "@/generated/prisma/client";
import { reportDocument, reportMetrics, type ReportDataset, type ReportDocument } from "@/lib/report-document";
import { reportFilterSchema, reportPageSize, reportQuery, type ReportFilters, type ReportKind } from "@/lib/reports";
import { dashboardCurrencies } from "@/server/dashboard";
import { prisma } from "@/server/db";
import { reportContacts, reportDebts, reportPayments, reportSummary } from "@/server/reports";
import { requireSession } from "@/server/require-session";

type SearchParams = Record<string, string | string[] | undefined>;

export default function ReportsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <Suspense fallback={<p role="status" className="py-10">Loading reports...</p>}><Reports searchParams={searchParams} /></Suspense>;
}

function ExportLinks({ kind, filters }: { kind: ReportKind; filters: ReportFilters }) {
  const query = reportQuery(filters);
  return <div className="flex flex-wrap gap-3 text-sm">
    <a className="underline" href={`/api/reports/${kind}/csv?${query}`}>Export {kind} CSV</a>
    <a className="underline" href={`/api/reports/${kind}/pdf?${query}`}>Export {kind} PDF</a>
  </div>;
}

function ReportTable({ document, kind, filters, page, pageKey, links }: {
  document: ReportDocument; kind: ReportKind; filters: ReportFilters; page: number;
  pageKey: "debtPage" | "contactPage" | "paymentPage" | "overduePage";
  links: Record<number, string>[];
}) {
  const hasNext = document.rows.length > reportPageSize;
  const rows = document.rows.slice(0, reportPageSize);
  return <section className="min-w-0 space-y-3 rounded-2xl border bg-card p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">{document.title}</h2><ExportLinks kind={kind} filters={filters} /></div>
    {rows.length === 0 ? <p className="text-sm text-muted-foreground">No matching records on this page.</p> : <div className="overflow-x-auto">
      <table className="w-full min-w-max text-left text-sm"><thead><tr>{document.headers.map((header) => <th key={header} scope="col" className="border-b px-3 py-2 font-medium">{header}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex} className="max-w-72 whitespace-pre-wrap break-words border-b px-3 py-2">{links[index]?.[cellIndex] ? <Link className="underline" href={links[index][cellIndex]}>{cell}</Link> : cell}</td>)}</tr>)}</tbody>
      </table>
    </div>}
    <div className="flex flex-wrap gap-4 text-sm"><span>Page {page}</span>
      {page > 1 && <Link className="underline" href={`/reports?${reportQuery(filters, { [pageKey]: String(page - 1) })}#${kind}`}>Previous {kind}</Link>}
      {hasNext && <Link className="underline" href={`/reports?${reportQuery(filters, { [pageKey]: String(page + 1) })}#${kind}`}>Next {kind}</Link>}
    </div>
  </section>;
}

async function Reports({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requireSession();
  const parsed = reportFilterSchema.safeParse(await searchParams);
  if (!parsed.success) return <div className="py-10"><h1 className="text-3xl font-semibold">Reports</h1><p role="alert" className="mt-4 text-destructive">Invalid report filters. Enter a valid currency, contact, date range, and page.</p><Link className="mt-4 inline-block underline" href="/reports">Reset filters</Link></div>;
  const filters = parsed.data;
  const now = new Date();
  let data;
  try {
    data = await prisma.$transaction(async (tx) => {
      const userId = session.user.id;
      const [summary, debts, contacts, payments, overdue, choices, currencies] = await Promise.all([
        reportSummary(tx, userId, filters, now),
        reportDebts(tx, userId, filters, reportPageSize + 1, (filters.debtPage - 1) * reportPageSize, false, now),
        reportContacts(tx, userId, filters, reportPageSize + 1, (filters.contactPage - 1) * reportPageSize, now),
        reportPayments(tx, userId, filters, reportPageSize + 1, (filters.paymentPage - 1) * reportPageSize, now),
        reportDebts(tx, userId, filters, reportPageSize + 1, (filters.overduePage - 1) * reportPageSize, true, now),
        tx.contact.findMany({ where: { userId }, select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }] }),
        dashboardCurrencies(tx, userId),
      ]);
      return { summary, debts, contacts, payments, overdue, choices, currencies };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  } catch {
    console.error("Reports could not be loaded.");
    return <div className="py-10"><h1 className="text-3xl font-semibold">Reports</h1><p role="alert" className="mt-4 text-destructive">Unable to load reports. Please try again.</p><Link className="mt-4 inline-block underline" href="/reports">Retry reports</Link></div>;
  }
  const document = (dataset: ReportDataset) => reportDocument(dataset, data.summary, filters.currency);
  const control = "block h-10 max-w-full rounded-lg border bg-background px-3";
  return <div className="space-y-7 py-8 sm:py-10">
    <div><h1 className="text-3xl font-semibold">Reports</h1><p className="mt-2 text-sm text-muted-foreground">Debt ledger reports · Asia/Yangon · {filters.currency}</p></div>
    <form className="flex flex-wrap items-end gap-3 rounded-2xl border bg-card p-4">
      <label className="space-y-1 text-sm">From<input className={control} name="from" type="date" defaultValue={filters.from} /></label>
      <label className="space-y-1 text-sm">To<input className={control} name="to" type="date" defaultValue={filters.to} /></label>
      <label className="space-y-1 text-sm">Contact<select className={control} name="contact" defaultValue={filters.contact}><option value="">All contacts</option>{filters.contact && !data.choices.some((c) => c.id === filters.contact) && <option value={filters.contact}>No matching contact</option>}{data.choices.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label className="space-y-1 text-sm">Debt type<select className={control} name="type" defaultValue={filters.type}><option value="">All types</option><option value="RECEIVABLE">Receivable</option><option value="PAYABLE">Payable</option></select></label>
      <label className="space-y-1 text-sm">Current status<select className={control} name="status" defaultValue={filters.status}><option value="">All statuses</option><option value="ACTIVE">Active</option><option value="PARTIALLY_PAID">Partially paid</option><option value="PAID">Paid</option><option value="OVERDUE">Overdue</option></select></label>
      <label className="space-y-1 text-sm">Payment method<select className={control} name="method" defaultValue={filters.method}><option value="">All methods</option><option value="CASH">Cash</option><option value="BANK_TRANSFER">Bank transfer</option><option value="MOBILE_WALLET">Mobile wallet</option><option value="OTHER">Other</option></select></label>
      <label className="space-y-1 text-sm">Currency<select className={control} name="currency" defaultValue={filters.currency}>{[...new Set([...data.currencies, filters.currency])].map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
      <button className="h-10 rounded-lg bg-primary px-4 text-sm text-primary-foreground">Apply filters</button><Link className="h-10 content-center px-2 text-sm underline" href="/reports">Reset</Link>
      <p className="w-full text-xs text-muted-foreground">Period totals use debt start dates and payment dates. Balances, debt lists, statuses and overdue results are current across all dates. A payment method selects debts with a matching valid payment in the period; balances still include every valid payment. Archived records are included; voided payments are excluded.</p>
    </form>
    <section className="space-y-3 rounded-2xl border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">Debt summary</h2><ExportLinks kind="summary" filters={filters} /></div>
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{reportMetrics(data.summary, filters.currency).map(([label, value]) => <div key={label} className="min-w-0 rounded-lg border p-3"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-1 break-words font-semibold">{value}</dd></div>)}</dl>
    </section>
    <div id="contacts"><ReportTable document={document({ kind: "contacts", rows: data.contacts })} kind="contacts" filters={filters} page={filters.contactPage} pageKey="contactPage" links={data.contacts.map((c) => ({ 0: `/contacts/${c.id}` }))} /></div>
    <div id="payments"><ReportTable document={document({ kind: "payments", rows: data.payments })} kind="payments" filters={filters} page={filters.paymentPage} pageKey="paymentPage" links={data.payments.map((p) => ({ 0: `/debts/${p.debtId}/payments/${p.id}`, 1: `/contacts/${p.contactId}`, 2: `/debts/${p.debtId}` }))} /></div>
    <div id="overdue"><ReportTable document={document({ kind: "overdue", rows: data.overdue })} kind="overdue" filters={filters} page={filters.overduePage} pageKey="overduePage" links={data.overdue.map((d) => ({ 0: `/contacts/${d.contactId}`, 1: `/debts/${d.id}` }))} /></div>
    <div id="debts"><ReportTable document={document({ kind: "debts", rows: data.debts })} kind="debts" filters={filters} page={filters.debtPage} pageKey="debtPage" links={data.debts.map((d) => ({ 0: `/contacts/${d.contactId}`, 1: `/debts/${d.id}` }))} /></div>
  </div>;
}
