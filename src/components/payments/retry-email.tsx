"use client";

import { useActionState } from "react";
import { retryEmailAction } from "@/app/(app)/email-history/actions";
import { Button } from "@/components/ui/button";

export function RetryEmail({ id }: { id: string }) {
  const [state, action, pending] = useActionState(retryEmailAction, { error: "" });
  return <form action={action} onSubmit={(event) => { if (!window.confirm("Retry this failed email?")) event.preventDefault(); }}>
    <input type="hidden" name="id" value={id} />
    <Button type="submit" variant="outline" disabled={pending}>{pending ? "Queuing…" : "Resend email"}</Button>
    {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
    {state.success && <p role="status" className="text-sm">{state.success}</p>}
  </form>;
}
