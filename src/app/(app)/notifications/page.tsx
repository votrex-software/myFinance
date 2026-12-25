import Link from "next/link";
import { Suspense } from "react";
import { DebtList } from "@/components/debts/debt-list";
import { ReminderList } from "@/components/reminders/reminder-list";
import { dateValue } from "@/lib/debts";
import { yangonDate } from "@/lib/transactions";
import { listDebts } from "@/server/debts";
import { prisma } from "@/server/db";
import { listReminders } from "@/server/reminders";
import { requireSession } from "@/server/require-session";

export default function NotificationsPage() {
  return <Suspense fallback={<p className="py-10">Loading notifications…</p>}><Notifications /></Suspense>;
}

async function Notifications() {
  const session = await requireSession();
  const today = yangonDate(new Date());
  const [debts, upcoming, overdue, history] = await Promise.all([
    listDebts(prisma, session.user.id),
    listReminders(prisma, session.user.id, { view: "upcoming" }),
    listReminders(prisma, session.user.id, { view: "overdue" }),
    listReminders(prisma, session.user.id, { view: "history" }),
  ]);
  const due = debts.filter((debt) => !debt.isPaid && debt.dueDate);
  return <div className="space-y-8 py-8">
    <div><h1 className="text-3xl font-semibold">Notification center</h1><p className="mt-2 text-sm text-muted-foreground">In-app information only · Asia/Yangon. Email, SMS and push notifications are not sent.</p></div>
    <section className="space-y-3"><h2 className="text-xl font-semibold">Upcoming debt due dates</h2><p className="text-sm text-muted-foreground">Includes debts due today.</p><DebtList debts={due.filter((debt) => debt.dueDate && dateValue(debt.dueDate) >= today)} /><Link href="/due-dates" className="inline-block text-sm underline">View due dates</Link></section>
    <section className="space-y-3"><h2 className="text-xl font-semibold">Overdue debts</h2><DebtList debts={due.filter((debt) => debt.dueDate && dateValue(debt.dueDate) < today)} /><Link href="/due-dates?filter=overdue" className="inline-block text-sm underline">View overdue debts</Link></section>
    <section className="space-y-3"><h2 className="text-xl font-semibold">Overdue reminders</h2><ReminderList reminders={overdue} /><Link href="/reminders?view=overdue" className="inline-block text-sm underline">View overdue reminders</Link></section>
    <section className="space-y-3"><h2 className="text-xl font-semibold">Scheduled reminders</h2><ReminderList reminders={upcoming} /><Link href="/reminders" className="inline-block text-sm underline">Manage reminders</Link></section>
    <section className="space-y-3"><h2 className="text-xl font-semibold">Completed reminders</h2><ReminderList reminders={history.filter((reminder) => reminder.status === "COMPLETED")} /><Link href="/reminders?view=history" className="inline-block text-sm underline">View reminder history</Link></section>
  </div>;
}
