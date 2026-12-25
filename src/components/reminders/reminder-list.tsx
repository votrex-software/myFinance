import Link from "next/link";
import { dateValue } from "@/lib/debts";
import { reminderLabels } from "@/lib/reminders";
import type { ReminderRow } from "@/server/reminders";

export function ReminderList({ reminders }: { reminders: ReminderRow[] }) {
  if (!reminders.length) return <p className="rounded-2xl border border-dashed p-6 text-sm text-muted-foreground">No reminders found.</p>;
  return <ul className="space-y-3">{reminders.map((reminder) => <li key={reminder.id}>
    <Link href={`/reminders/${reminder.id}`} className="block rounded-2xl border bg-card p-4 hover:border-emerald-600">
      <p className="break-words font-semibold">{reminder.message}</p>
      <p className="mt-1 break-words text-sm text-muted-foreground">{reminder.debtTitle} · {reminder.contactName}</p>
      <p className="mt-2 text-sm">{dateValue(reminder.reminderDate)} · {reminderLabels[reminder.reminderType]} · {reminder.status}</p>
      {reminder.cancellationReason && <p className="mt-1 text-xs text-muted-foreground">{reminder.cancellationReason}</p>}
    </Link>
  </li>)}</ul>;
}
