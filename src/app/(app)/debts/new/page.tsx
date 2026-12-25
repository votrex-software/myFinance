import { randomUUID } from "node:crypto";
import Link from "next/link";
import { Suspense } from "react";
import { DebtForm } from "@/components/debts/debt-form";
import { yangonDate } from "@/lib/transactions";
import { listContacts } from "@/server/contacts";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

export default function NewDebtPage() {
  return <Suspense fallback={<p>Loading…</p>}><NewDebt /></Suspense>;
}

async function NewDebt() {
  const session = await requireSession();
  const contacts = (await listContacts(prisma, session.user.id)).filter((contact) => !contact.archivedAt).map(({ id, name }) => ({ id, name }));
  return <div className="py-8"><h1 className="text-3xl font-semibold">Add debt</h1>{contacts.length ? <DebtForm requestId={randomUUID()} contacts={contacts} today={yangonDate(new Date())} /> : <p className="mt-6 text-sm">Add an active <Link className="underline" href="/contacts/new">contact</Link> before recording a debt.</p>}</div>;
}
