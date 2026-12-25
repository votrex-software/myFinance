import { randomUUID } from "node:crypto";
import Link from "next/link";
import { Suspense } from "react";
import { DebtForm } from "@/components/debts/debt-form";
import { addDaysToDate } from "@/lib/settings";
import { yangonDate } from "@/lib/transactions";
import { listContacts } from "@/server/contacts";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";
import { getSettings } from "@/server/settings";

export default function NewDebtPage() {
  return <Suspense fallback={<p>Loading…</p>}><NewDebt /></Suspense>;
}

async function NewDebt() {
  const session = await requireSession();
  const [contacts, settings] = await Promise.all([
    listContacts(prisma, session.user.id),
    getSettings(prisma, session.user.id),
  ]);
  const today = yangonDate(new Date());
  const activeContacts = contacts.filter((contact) => !contact.archivedAt).map(({ id, name }) => ({ id, name }));
  const defaults = {
    debtType: settings.defaultDebtType,
    currency: settings.defaultCurrency,
    dueDate: settings.defaultDueDateDays ? addDaysToDate(today, settings.defaultDueDateDays) : "",
  };
  return <div className="py-8"><h1 className="text-3xl font-semibold">Add debt</h1>{activeContacts.length ? <DebtForm requestId={randomUUID()} contacts={activeContacts} today={today} defaults={defaults} /> : <p className="mt-6 text-sm">Add an active <Link className="underline" href="/contacts/new">contact</Link> before recording a debt.</p>}</div>;
}
