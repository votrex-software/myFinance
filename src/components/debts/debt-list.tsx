import Link from "next/link";
import { formatAccountAmount } from "@/lib/accounts";
import { dateValue } from "@/lib/debts";
import type { listDebts } from "@/server/debts";

export function DebtList({ debts }: { debts: Awaited<ReturnType<typeof listDebts>> }) {
  if (!debts.length) return <p className="rounded-2xl border border-dashed p-8 text-sm text-muted-foreground">No debts found.</p>;
  return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{debts.map((debt) => (
    <Link key={debt.id} href={`/debts/${debt.id}`} className="min-w-0 rounded-2xl border border-border bg-card p-5 hover:border-emerald-600">
      <h2 className="break-words font-semibold">{debt.title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{debt.contact.name} · {debt.debtType === "RECEIVABLE" ? "Receivable" : "Payable"}</p>
      <p className="mt-4 text-xs text-muted-foreground">Original principal</p>
      <p className="break-all text-lg font-semibold">{formatAccountAmount(debt.principalAmount.toFixed(), debt.currency)}</p>
      <p className="mt-3 text-xs text-muted-foreground">Start: {dateValue(debt.startDate)} · Due: {debt.dueDate ? dateValue(debt.dueDate) : "Not set"}</p>
      <p className="mt-2 text-sm">{debt.status.replaceAll("_", " ")}{debt.status === "OVERDUE" && debt.hasPayment ? " · Partially paid" : ""}{debt.archivedAt ? " · Archived" : ""}</p>
    </Link>
  ))}</div>;
}
