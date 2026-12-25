import { randomUUID } from "node:crypto";
import Link from "next/link";
import { Suspense } from "react";
import { TransactionForm } from "@/components/transactions/transaction-form";
import { yangonDate } from "@/lib/transactions";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";
import { transactionOptions } from "@/server/transaction-query";

export default function NewTransactionPage() {
  return <Suspense fallback={<p className="py-10 text-sm text-muted-foreground">Loading…</p>}><NewTransaction /></Suspense>;
}

async function NewTransaction() {
  const session = await requireSession();
  const options = await transactionOptions(prisma, session.user.id);
  return (
    <div className="py-8 sm:py-10">
      <h1 className="text-3xl font-semibold tracking-tight">Add transaction</h1>
      <p className="mt-2 text-sm text-muted-foreground">Record income, an expense, or a transfer.</p>
      {options.accounts.some((account) => !account.archived)
        ? <TransactionForm {...options} today={yangonDate(new Date())} requestId={randomUUID()} />
        : <p className="mt-6 text-sm text-muted-foreground">Add an active <Link className="underline" href="/accounts/new">account</Link> first.</p>}
    </div>
  );
}
