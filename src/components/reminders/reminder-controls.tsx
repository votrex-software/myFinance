"use client";

import { useActionState } from "react";
import { finishReminderAction } from "@/app/(app)/reminders/actions";
import { Button } from "@/components/ui/button";

export function ReminderControls({ id, debtId, updatedAt }: { id: string; debtId: string; updatedAt: string }) {
  const [completedState, complete, completing] = useActionState(finishReminderAction.bind(null, id, debtId, "COMPLETED"), { error: "" });
  const [cancelledState, cancel, cancelling] = useActionState(finishReminderAction.bind(null, id, debtId, "CANCELLED"), { error: "" });
  return <div className="flex flex-wrap gap-3">
    <form action={complete}><input type="hidden" name="updatedAt" value={updatedAt} /><Button type="submit" disabled={completing || cancelling}>Mark completed</Button>{completedState.error && <p role="alert" className="text-sm text-destructive">{completedState.error}</p>}</form>
    <form action={cancel} onSubmit={(event) => { if (!window.confirm("Delete this reminder? It will be cancelled and retained in history.")) event.preventDefault(); }}><input type="hidden" name="updatedAt" value={updatedAt} /><Button type="submit" variant="outline" disabled={completing || cancelling}>Delete reminder</Button>{cancelledState.error && <p role="alert" className="text-sm text-destructive">{cancelledState.error}</p>}</form>
  </div>;
}
