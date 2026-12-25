import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { DebtForm } from "@/components/debts/debt-form";
import { dateValue } from "@/lib/debts";
import { prisma } from "@/server/db";
import { getDebt } from "@/server/debts";
import { requireSession } from "@/server/require-session";

export default function EditDebtPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<p>Loading debt…</p>}><EditDebt params={params} /></Suspense>;
}

async function EditDebt({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const debt = await getDebt(prisma, session.user.id, id);
  if (!debt) notFound();
  const input = { id, title: debt.title, startDate: dateValue(debt.startDate), dueDate: debt.dueDate ? dateValue(debt.dueDate) : "", notes: debt.notes ?? "", updatedAt: debt.updatedAt.toISOString() };
  return <div className="py-8"><h1 className="text-3xl font-semibold">Edit debt</h1><p className="mt-2 text-sm text-muted-foreground">Principal, currency, direction and contact cannot be changed.</p><DebtForm key={JSON.stringify(input)} debt={input} /></div>;
}
