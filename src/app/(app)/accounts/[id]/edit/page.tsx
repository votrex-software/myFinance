import { Suspense } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AccountForm } from "@/components/accounts/account-form";
import { listAccounts } from "@/server/accounts";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

export default function EditAccountPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<p className="py-10 text-sm text-muted-foreground">Loading account…</p>}><EditAccount params={params} /></Suspense>;
}

async function EditAccount({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [account] = await listAccounts(prisma, session.user.id, id);
  if (!account) notFound();
  return (
    <div className="py-8 sm:py-10">
      <h1 className="text-3xl font-semibold tracking-tight">Edit account</h1>
      <p className="mt-2 text-sm text-muted-foreground">Update account details.</p>
      <AccountForm account={{
        id: account.id, name: account.name, type: account.type, currency: account.currency,
        openingBalance: account.openingBalance.toFixed(), hasHistory: account.hasHistory,
      }} />
    </div>
  );
}
