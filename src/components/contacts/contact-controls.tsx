"use client";

import { useActionState } from "react";
import { archiveContactAction, deleteContactAction } from "@/app/(app)/contacts/actions";
import { Button } from "@/components/ui/button";

export function ContactControls({ id, archived }: { id: string; archived: boolean }) {
  const [archiveState, archive, archiving] = useActionState(archiveContactAction.bind(null, id), { error: "" });
  const [deleteState, remove, deleting] = useActionState(deleteContactAction.bind(null, id), { error: "" });
  return <div className="flex flex-wrap gap-2">
    {!archived && <form action={archive} onSubmit={(event) => { if (!window.confirm("Archive this contact? Debt history will remain visible.")) event.preventDefault(); }}><Button type="submit" variant="outline" disabled={archiving}>Archive contact</Button>{archiveState.error && <p role="alert">{archiveState.error}</p>}</form>}
    <form action={remove} onSubmit={(event) => { if (!window.confirm("Delete this contact permanently if it has no debt history? Contacts with debt history will be archived instead.")) event.preventDefault(); }}><Button type="submit" variant="outline" disabled={deleting}>Delete contact</Button>{deleteState.error && <p role="alert" className="text-sm text-destructive">{deleteState.error}</p>}</form>
  </div>;
}
