"use client";

import { useActionState } from "react";
import { archiveCategoryAction } from "@/app/(app)/categories/actions";
import { Button } from "@/components/ui/button";

export function ArchiveCategory({ id }: { id: string }) {
  const [state, action, pending] = useActionState(archiveCategoryAction.bind(null, id), { error: "" });
  return (
    <form action={action} onSubmit={(event) => {
      if (!window.confirm("Archive this category? Its historical transactions will be retained.")) event.preventDefault();
    }}>
      <Button variant="outline" type="submit" disabled={pending}>{pending ? "Archiving…" : "Archive category"}</Button>
      {state.error && <p role="alert" className="mt-2 text-sm text-destructive">{state.error}</p>}
    </form>
  );
}
