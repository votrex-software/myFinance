import Link from "next/link";
import { Suspense } from "react";
import { formatDateTimeValue } from "@/lib/settings";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";
import { getSettings } from "@/server/settings";

export default function BackupDataPage() {
  return <Suspense fallback={<p>Loading backup and data settings…</p>}><BackupData /></Suspense>;
}

async function BackupData() {
  const session = await requireSession();
  const settings = await getSettings(prisma, session.user.id);
  const currency = encodeURIComponent(settings.defaultCurrency);
  const csvExports = [
    { label: "Contacts CSV", href: `/api/reports/contacts/csv?currency=${currency}` },
    { label: "Debts CSV", href: `/api/reports/debts/csv?currency=${currency}` },
    { label: "Payment history CSV", href: `/api/reports/payments/csv?currency=${currency}` },
  ];
  const pdfExports = [
    { label: "Contacts PDF", href: `/api/reports/contacts/pdf?currency=${currency}` },
    { label: "Debts PDF", href: `/api/reports/debts/pdf?currency=${currency}` },
    { label: "Payment history PDF", href: `/api/reports/payments/pdf?currency=${currency}` },
  ];
  return <section className="space-y-6">
    <div>
      <h2 className="text-2xl font-semibold">Backup &amp; Data</h2>
      <p className="mt-2 text-sm text-muted-foreground">Download owner-scoped exports and review data safety. Full database administration is handled outside the application.</p>
    </div>
    <section className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6" aria-labelledby="backup-heading">
      <div>
        <h2 id="backup-heading" className="text-lg font-semibold">Data backup</h2>
        <p className="mt-1 text-sm text-muted-foreground">Download a structured JSON backup of this owner&apos;s accounts, categories, transactions, contacts, debts, payments, reminders, settings, and receipts. It excludes passwords, sessions, and database internals. It is an application data export, not a PostgreSQL database dump.</p>
      </div>
      <dl className="text-sm">
        <dt className="text-muted-foreground">Last data export</dt>
        <dd>{settings.lastDataExportAt ? formatDateTimeValue(settings.lastDataExportAt, settings.dateFormat, settings.timezone) : "No export recorded yet"}</dd>
      </dl>
      <div className="flex flex-wrap items-center gap-3">
        <a href="/api/settings/export" download className="inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Download data backup</a>
        <Link href="/reports" className="text-sm underline">Open reports and exports</Link>
      </div>
      <p className="text-xs text-muted-foreground">Exports include a SHA-256 digest of the exported payload and are sent with private, no-store caching headers.</p>
    </section>
    <section className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6" aria-labelledby="exports-heading">
      <div>
        <h2 id="exports-heading" className="text-lg font-semibold">Export contacts, debts, and payment history</h2>
        <p className="mt-1 text-sm text-muted-foreground">Exports use the existing report filters for {settings.defaultCurrency}. Adjust filters on the Reports page before downloading for another currency or date range.</p>
      </div>
      <div className="flex flex-wrap gap-2">{csvExports.map((item) => <a key={item.href} href={item.href} download className="inline-flex h-10 items-center rounded-lg border px-3 text-sm hover:bg-muted">{item.label}</a>)}</div>
      <div className="flex flex-wrap gap-2">{pdfExports.map((item) => <a key={item.href} href={item.href} download className="inline-flex h-10 items-center rounded-lg border px-3 text-sm hover:bg-muted">{item.label}</a>)}</div>
      <p className="text-xs text-muted-foreground">CSV exports allow up to 5,000 rows; PDF exports allow up to 300 rows. Downloaded files are not encrypted by the application; store them privately.</p>
    </section>
    <section className="space-y-3 rounded-2xl border border-amber-300/70 bg-amber-50/70 p-5 text-sm text-amber-950 sm:p-6 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100" aria-labelledby="restore-heading">
      <h2 id="restore-heading" className="text-lg font-semibold">Restore and data safety</h2>
      <p>In-app restore is not available. Restoring an uploaded file could overwrite or corrupt financial history, so no unrestricted restore button is provided. Use the documented operational database backup and restore procedure in <code>docs/deployment.md</code> with a verified backup and explicit database-owner approval.</p>
      <p>Deleting records in the app can be permanent for unreferenced data or archive records that have history. Export a backup before destructive changes. Database credentials and connection strings are never shown here.</p>
    </section>
  </section>;
}
