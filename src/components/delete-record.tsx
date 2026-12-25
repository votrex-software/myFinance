"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";

export function DeleteRecord({ action, label, confirmation }: {
  action: (state: { error: string }) => Promise<{ error: string }>;
  label: string;
  confirmation: string;
}) {
  const [state, submit, pending] = useActionState(action, { error: "" });
  return <form action={submit} onSubmit={(event) => {
    if (!window.confirm(confirmation)) event.preventDefault();
  }}>
    <Button type="submit" variant="outline" disabled={pending}>{pending ? "Processing…" : label}</Button>
    {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
  </form>;
}
