"use client";

import { useActionState, useId } from "react";
import { voidTransactionAction } from "@/app/(app)/transactions/actions";
import { Button } from "@/components/ui/button";

export function VoidTransaction({ id, updatedAt }: { id: string; updatedAt: string }) {
  const fieldId = useId();
  const [state, action, pending] = useActionState(voidTransactionAction.bind(null, id), { error: "" });
  return (
    <details className="rounded-2xl border border-border bg-card p-5">
      <summary className="cursor-pointer text-sm font-medium">Delete transaction</summary>
      <p className="mt-3 text-sm text-muted-foreground">Voiding removes its effect from balances but retains the transaction and its history. It cannot be undone.</p>
      <form action={action} className="mt-4 space-y-3" onSubmit={(event) => {
        if (!window.confirm("Void this transaction? Its balance effects will be removed.")) event.preventDefault();
      }}>
        <input type="hidden" name="updatedAt" value={updatedAt} />
        <label htmlFor={fieldId} className="block text-sm font-medium">Reason (optional)</label>
        <textarea id={fieldId} name="reason" maxLength={500} rows={2} className="w-full rounded-lg border border-input bg-background p-3 text-sm focus-visible:ring-2 focus-visible:ring-ring" />
        {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
        <Button type="submit" variant="destructive" disabled={pending}>{pending ? "Voiding…" : "Confirm void"}</Button>
      </form>
    </details>
  );
}
