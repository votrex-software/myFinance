import Link from "next/link";
import { Suspense } from "react";
import { RetryEmail } from "@/components/payments/retry-email";
import { formatDateTimeValue, formatDateValue } from "@/lib/settings";
import { dateValue } from "@/lib/debts";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

export default function EmailHistoryPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  return <Suspense fallback={<p>Loading email history…</p>}><EmailHistory searchParams={searchParams} /></Suspense>;
}

async function EmailHistory({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const session = await requireSession();
  const rawPage = Number((await searchParams).page ?? "1");
  const page = Number.isSafeInteger(rawPage) && rawPage >= 1 && rawPage <= 10000 ? rawPage : 1;
  const rows = await prisma.emailLog.findMany({
    where: { userId: session.user.id }, include: { payment: { select: { paymentDate: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 26, skip: (page - 1) * 25,
  });
  return <section className="space-y-5 py-8">
    <h1 className="text-3xl font-semibold">Payment email history</h1>
    <p className="text-sm text-muted-foreground">Sent means accepted by Resend; delivered means accepted by the recipient&apos;s mail server.</p>
    {!rows.length && <p>No email notifications found.</p>}
    <div className="space-y-4">{rows.slice(0, 25).map((row) => <article key={row.id} className="space-y-2 rounded-xl border border-border p-4 text-sm">
      <h2 className="font-semibold">{row.subject ?? "Payment email"}</h2>
      <p>Receipt: {row.receiptNumber ?? "Unavailable"} · Payment date: {formatDateValue(dateValue(row.payment.paymentDate))}</p>
      <p>Recipient: {row.recipientEmail ?? "Unavailable"} · Status: {row.status}</p>
      <p>Sent: {row.sentAt ? formatDateTimeValue(row.sentAt) : "Not sent"} · Attempts: {row.attemptCount} · Retries: {Math.max(0, row.attemptCount - 1)}</p>
      {row.errorMessage && <p>{row.errorMessage}</p>}
      <Link href={`/debts/${row.debtId}/payments/${row.paymentId}`} className="underline">View payment</Link>
      {row.status === "FAILED" && !row.providerMessageId && row.attemptCount < 5 && <RetryEmail id={row.id} />}
    </article>)}</div>
    <nav className="flex gap-4 text-sm">
      {page > 1 && <Link href={`/email-history?page=${page - 1}`} className="underline">Previous</Link>}
      {rows.length > 25 && <Link href={`/email-history?page=${page + 1}`} className="underline">Next</Link>}
    </nav>
  </section>;
}
