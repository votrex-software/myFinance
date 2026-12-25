import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { ContactControls } from "@/components/contacts/contact-controls";
import { DebtList } from "@/components/debts/debt-list";
import { getContact } from "@/server/contacts";
import { prisma } from "@/server/db";
import { listDebts } from "@/server/debts";
import { requireSession } from "@/server/require-session";

export default function ContactPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<p>Loading contact…</p>}><ContactDetails params={params} /></Suspense>;
}

async function ContactDetails({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [contact, debts] = await Promise.all([getContact(prisma, session.user.id, id), listDebts(prisma, session.user.id, { contactId: id })]);
  if (!contact) notFound();
  return <div className="space-y-7 py-8">
    <Link href="/contacts" className="text-sm underline">← All contacts</Link>
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="break-words text-3xl font-semibold">{contact.name}</h1><p className="mt-2 text-sm text-muted-foreground">{contact.contactType === "PERSONAL" ? "Personal" : "Business"}{contact.archivedAt ? " · Archived" : ""}</p></div><div className="flex flex-wrap gap-2"><Link href={`/contacts/${id}/edit`} className="rounded-lg border px-3 py-2 text-sm">Edit contact</Link><ContactControls id={id} archived={!!contact.archivedAt} /></div></div>
    <dl className="space-y-3 rounded-2xl border bg-card p-5 text-sm">{([["Phone", contact.phoneNumber], ["Email", contact.email], ["Address", contact.address], ["Notes", contact.notes]] as const).map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="break-words whitespace-pre-wrap">{value || "Not set"}</dd></div>)}</dl>
    <section className="space-y-4"><h2 className="text-xl font-semibold">Associated debts</h2><DebtList debts={debts} /></section>
  </div>;
}
