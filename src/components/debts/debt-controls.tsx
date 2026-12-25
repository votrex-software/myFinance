"use client";

import { useActionState } from "react";
import { archiveDebtAction } from "@/app/(app)/debts/actions";
import { Button } from "@/components/ui/button";

export function DebtControls({ id }: { id: string }) {
  const [state, action, pending] = useActionState(archiveDebtAction.bind(null, id), { error: "" });
  return <form action={action} onSubmit={(event) => { if (!window.confirm("Archive this debt? It will remain in the ledger.")) event.preventDefault(); }}>
    <Button type="submit" variant="outline" disabled={pending}>Archive debt</Button>
    {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
  </form>;
}
