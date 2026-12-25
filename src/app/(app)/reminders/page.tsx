import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";
import { ReminderList } from "@/components/reminders/reminder-list";
import { listReminders } from "@/server/reminders";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

type SearchParams = Record<string, string | string[] | undefined>;
const filters = z.object({ view: z.enum(["upcoming", "overdue", "history", "all"]).default("upcoming"), debtId: z.uuid().optional() });

export default function RemindersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <Suspense fallback={<p className="py-10">Loading reminders…</p>}><Reminders searchParams={searchParams} /></Suspense>;
}

async function Reminders({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requireSession();
  const parsed = filters.safeParse(await searchParams);
  if (!parsed.success) return <p role="alert" className="py-10 text-destructive">Invalid reminder filter.</p>;
  const { view, debtId } = parsed.data;
  const reminders = await listReminders(prisma, session.user.id, { view, debtId });
  const link = (next: string) => `/reminders?${new URLSearchParams({ view: next, ...(debtId ? { debtId } : {}) })}`;
  return <div className="space-y-7 py-8">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-3xl font-semibold">Reminders</h1><p className="mt-2 text-sm text-muted-foreground">Date-only, in-app reminders · Asia/Yangon. No external notifications are sent.</p></div><Link href={debtId ? `/reminders/new?debtId=${debtId}` : "/reminders/new"} className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">Add reminder</Link></div>
    <nav aria-label="Reminder views" className="flex flex-wrap gap-4 text-sm">{([["upcoming", "Upcoming"], ["overdue", "Overdue"], ["history", "History"], ["all", "All"]] as const).map(([key, label]) => <Link key={key} href={link(key)} aria-current={view === key ? "page" : undefined} className={view === key ? "font-semibold underline" : "underline"}>{label}</Link>)}</nav>
    {debtId && <Link href="/reminders" className="inline-block text-sm underline">Show reminders for all debts</Link>}
    <ReminderList reminders={reminders} />
  </div>;
}
