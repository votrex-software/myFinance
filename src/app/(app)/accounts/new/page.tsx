import { Suspense } from "react";
import { AccountForm } from "@/components/accounts/account-form";
import { requireSession } from "@/server/require-session";

export default function NewAccountPage() {
  return <Suspense fallback={<p className="py-10 text-sm text-muted-foreground">Loading…</p>}><NewAccount /></Suspense>;
}

async function NewAccount() {
  await requireSession();
  return (
    <div className="py-8 sm:py-10">
      <h1 className="text-3xl font-semibold tracking-tight">Add account</h1>
      <p className="mt-2 text-sm text-muted-foreground">Enter the balance you are starting with.</p>
      <AccountForm />
    </div>
  );
}
