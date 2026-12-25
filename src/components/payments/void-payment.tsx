"use client";

import { useActionState } from "react";
import { voidPaymentAction } from "@/app/(app)/debts/[id]/payments/actions";
import { Button } from "@/components/ui/button";

export function VoidPayment({ debtId, id, updatedAt }: { debtId: string; id: string; updatedAt: string }) {
  const [state, action, pending] = useActionState(voidPaymentAction.bind(null, debtId, id), { error: "" });
  return <details className="rounded-2xl border border-border p-5">
    <summary className="cursor-pointer font-medium">Delete payment</summary>
    <p className="mt-2 text-sm text-muted-foreground">Deleting voids the payment, keeps its history, and recalculates the balance. This cannot be undone.</p>
    <form action={action} onSubmit={(event) => { if (!window.confirm("Void this payment? Its history will be retained.")) event.preventDefault(); }} className="mt-4 space-y-3">
      <input type="hidden" name="updatedAt" value={updatedAt} />
      <label className="block text-sm">Reason (optional)<textarea name="reason" maxLength={500} className="mt-2 block h-20 w-full rounded-lg border bg-background p-2" /></label>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <Button type="submit" variant="outline" disabled={pending}>{pending ? "Voiding…" : "Confirm delete"}</Button>
    </form>
  </details>;
}
