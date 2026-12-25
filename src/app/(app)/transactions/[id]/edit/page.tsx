import { Suspense } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { TransactionForm } from "@/components/transactions/transaction-form";
import { yangonDate } from "@/lib/transactions";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";
import { transactionOptions } from "@/server/transaction-query";

export default function EditTransactionPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<p className="py-10 text-sm text-muted-foreground">Loading transaction…</p>}><EditTransaction params={params} /></Suspense>;
}

async function EditTransaction({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [transaction, options] = await Promise.all([
    prisma.transaction.findFirst({ where: { id, userId: session.user.id } }),
    transactionOptions(prisma, session.user.id),
  ]);
  if (!transaction || transaction.voidedAt) notFound();
  return (
    <div className="py-8 sm:py-10">
      <h1 className="text-3xl font-semibold tracking-tight">Edit transaction</h1>
      <p className="mt-2 text-sm text-muted-foreground">The previous values will be retained in the revision history.</p>
      <TransactionForm {...options} today={yangonDate(new Date())} transaction={{
        id: transaction.id, updatedAt: transaction.updatedAt.toISOString(), type: transaction.type,
        accountId: transaction.accountId, destinationAccountId: transaction.destinationAccountId ?? "",
        categoryId: transaction.categoryId ?? "", amount: transaction.amount.toFixed(),
        exchangeRate: transaction.exchangeRate?.toFixed() ?? "", date: yangonDate(transaction.occurredAt),
        description: transaction.description ?? "", notes: transaction.notes ?? "",
      }} />
    </div>
  );
}
