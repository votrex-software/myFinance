"use client";

import Link from "next/link";
import { useActionState, useId } from "react";
import { createReminderAction, updateReminderAction } from "@/app/(app)/reminders/actions";
import { Button } from "@/components/ui/button";
import { reminderLabels, reminderTypes, type ReminderInput } from "@/lib/reminders";

type ExistingReminder = ReminderInput & { id: string; debtId: string; updatedAt: string };
const field = "block h-11 w-full rounded-lg border bg-background px-3 text-sm";

export function ReminderForm({ reminder, requestId, debts, selectedDebt, today, reminderDaysBefore }: {
  reminder?: ExistingReminder; requestId?: string; debts?: { id: string; title: string; contact: { name: string } }[];
  selectedDebt?: string; today: string; reminderDaysBefore?: number;
}) {
  const id = useId();
  const [state, action, pending] = useActionState(reminder ? updateReminderAction.bind(null, reminder.id, reminder.debtId) : createReminderAction, { error: "" });
  return <form action={action} className="mt-7 max-w-xl space-y-5 rounded-2xl border bg-card p-5 sm:p-7">
    {reminder ? <input type="hidden" name="updatedAt" value={reminder.updatedAt} /> : <>
      <input type="hidden" name="requestId" value={requestId} />
      <label className="block space-y-2 text-sm" htmlFor={`${id}-debt`}>Debt<select id={`${id}-debt`} name="debtId" required defaultValue={selectedDebt ?? ""} className={field}><option value="" disabled>Select an outstanding debt</option>{debts?.map((debt) => <option key={debt.id} value={debt.id}>{debt.title} · {debt.contact.name}</option>)}</select></label>
    </>}
    <label className="block space-y-2 text-sm" htmlFor={`${id}-type`}>Reminder type<select id={`${id}-type`} name="reminderType" defaultValue={reminder?.reminderType ?? "CUSTOM"} className={field}>{reminderTypes.map((type) => <option value={type} key={type}>{reminderLabels[type]}</option>)}</select></label>
    <label className="block space-y-2 text-sm" htmlFor={`${id}-date`}>Reminder date<input id={`${id}-date`} name="reminderDate" type="date" required defaultValue={reminder?.reminderDate ?? today} className={field} /></label>
    <label className="block space-y-2 text-sm" htmlFor={`${id}-message`}>Message<textarea id={`${id}-message`} name="message" required maxLength={1000} defaultValue={reminder?.message ?? ""} className={`${field} h-24 py-2`} /></label>
    <p className="text-xs text-muted-foreground">Dates use Asia/Yangon. Due-date types must be before, on, or after the debt&apos;s due date as selected. Custom reminders do not require a due date.{reminderDaysBefore ? ` Your notification schedule defaults to ${reminderDaysBefore} day${reminderDaysBefore === 1 ? "" : "s"} before the due date.` : ""}</p>
    {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
    <div className="flex items-center gap-4"><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save reminder"}</Button><Link href={reminder ? `/reminders/${reminder.id}` : "/reminders"} className="text-sm underline">Cancel</Link></div>
  </form>;
}
