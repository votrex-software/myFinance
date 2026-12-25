import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { ReminderControls } from "@/components/reminders/reminder-controls";
import { dateValue } from "@/lib/debts";
import { reminderLabels } from "@/lib/reminders";
import { prisma } from "@/server/db";
import { getReminder } from "@/server/reminders";
import { requireSession } from "@/server/require-session";

export default function ReminderPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<p>Loading reminder…</p>}><ReminderDetails params={params} /></Suspense>;
}

async function ReminderDetails({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const reminder = await getReminder(prisma, session.user.id, id);
  if (!reminder) notFound();
  return <div className="max-w-3xl space-y-7 py-8">
    <Link href="/reminders" className="text-sm underline">← All reminders</Link>
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="break-words text-3xl font-semibold">Reminder details</h1><p className="mt-2 text-sm text-muted-foreground">{reminder.status}</p></div>{reminder.status === "PENDING" && !reminder.debt.archivedAt && <Link href={`/reminders/${id}/edit`} className="rounded-lg border px-3 py-2 text-sm">Edit reminder</Link>}</div>
    <dl className="space-y-4 rounded-2xl border bg-card p-5 text-sm">
      <div><dt className="text-muted-foreground">Debt</dt><dd><Link href={`/debts/${reminder.debtId}`} className="underline">{reminder.debt.title}</Link></dd></div>
      <div><dt className="text-muted-foreground">Reminder date · Asia/Yangon</dt><dd>{dateValue(reminder.reminderDate)}</dd></div>
      <div><dt className="text-muted-foreground">Type</dt><dd>{reminderLabels[reminder.reminderType]}</dd></div>
      <div><dt className="text-muted-foreground">Message</dt><dd className="break-words whitespace-pre-wrap">{reminder.message}</dd></div>
      {reminder.cancellationReason && <div><dt className="text-muted-foreground">Cancellation reason</dt><dd>{reminder.cancellationReason}</dd></div>}
      {reminder.completedAt && <div><dt className="text-muted-foreground">Completed</dt><dd>{new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Yangon" }).format(reminder.completedAt)}</dd></div>}
    </dl>
    {reminder.status === "PENDING" && <ReminderControls id={id} debtId={reminder.debtId} updatedAt={reminder.updatedAt.toISOString()} />}
  </div>;
}
