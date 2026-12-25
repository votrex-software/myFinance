import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import { z } from "zod";
import { ReminderForm } from "@/components/reminders/reminder-form";
import { yangonDate } from "@/lib/transactions";
import { listDebts } from "@/server/debts";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";
import { getSettings } from "@/server/settings";

export default function NewReminderPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <Suspense fallback={<p>Loading reminder form…</p>}><NewReminder searchParams={searchParams} /></Suspense>;
}

async function NewReminder({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireSession();
  const query = z.object({ debtId: z.uuid().optional() }).safeParse(await searchParams);
  if (!query.success) return <p role="alert" className="py-10 text-destructive">Invalid debt selection.</p>;
  const [allDebts, settings] = await Promise.all([
    listDebts(prisma, session.user.id),
    getSettings(prisma, session.user.id),
  ]);
  const debts = allDebts
    .filter((debt) => !debt.isPaid && !debt.archivedAt)
    .map((debt) => ({ id: debt.id, title: debt.title, contact: { name: debt.contact.name } }));
  const selectedDebt = debts.some((debt) => debt.id === query.data.debtId) ? query.data.debtId : undefined;
  return <div className="py-8"><h1 className="text-3xl font-semibold">New reminder</h1>
    {query.data.debtId && !selectedDebt && <p role="alert" className="mt-4 text-sm text-destructive">This debt is unavailable, paid, or archived.</p>}
    {!debts.length && <p className="mt-4 text-sm text-muted-foreground">Create an outstanding, unarchived debt before scheduling a reminder.</p>}
    <ReminderForm requestId={randomUUID()} debts={debts} selectedDebt={selectedDebt} today={yangonDate(new Date())} reminderDaysBefore={settings.enableDueDateReminders ? settings.reminderDaysBefore : undefined} />
  </div>;
}
