"use client";

import { useActionState } from "react";
import { archiveAccountAction } from "@/app/(app)/accounts/actions";
import { Button } from "@/components/ui/button";

export function ArchiveAccount({ id }: { id: string }) {
  const [state, action, pending] = useActionState(archiveAccountAction.bind(null, id), { error: "" });
  return (
    <form action={action} onSubmit={(event) => {
      if (!window.confirm("Archive this account? Its transaction history will be retained.")) event.preventDefault();
    }}>
      <Button variant="outline" type="submit" disabled={pending}>{pending ? "Archiving…" : "Archive account"}</Button>
      {state.error && <p role="alert" className="mt-2 text-sm text-destructive">{state.error}</p>}
    </form>
  );
}
