import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { ReminderForm } from "@/components/reminders/reminder-form";
import { dateValue } from "@/lib/debts";
import { yangonDate } from "@/lib/transactions";
import { prisma } from "@/server/db";
import { getReminder } from "@/server/reminders";
import { requireSession } from "@/server/require-session";

export default function EditReminderPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<p>Loading reminder form…</p>}><EditReminder params={params} /></Suspense>;
}

async function EditReminder({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const reminder = await getReminder(prisma, session.user.id, id);
  if (!reminder) notFound();
  if (reminder.status !== "PENDING") return <p role="alert" className="py-10 text-destructive">Only pending reminders can be edited.</p>;
  if (reminder.debt.archivedAt) return <p role="alert" className="py-10 text-destructive">Reminders for archived debts cannot be edited.</p>;
  return <div className="py-8"><h1 className="text-3xl font-semibold">Edit reminder</h1><ReminderForm today={yangonDate(new Date())} reminder={{
    id, debtId: reminder.debtId, updatedAt: reminder.updatedAt.toISOString(), reminderType: reminder.reminderType,
    reminderDate: dateValue(reminder.reminderDate), message: reminder.message,
  }} /></div>;
}
