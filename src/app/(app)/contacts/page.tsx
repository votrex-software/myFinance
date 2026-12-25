import Link from "next/link";
import { Suspense } from "react";
import { listContacts } from "@/server/contacts";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

export default function ContactsPage({ searchParams }: { searchParams: Promise<{ search?: string; type?: string }> }) {
  return <Suspense fallback={<p>Loading contacts…</p>}><Contacts searchParams={searchParams} /></Suspense>;
}

async function Contacts({ searchParams }: { searchParams: Promise<{ search?: string; type?: string }> }) {
  const session = await requireSession();
  const params = await searchParams;
  const search = typeof params.search === "string" ? params.search.trim().slice(0, 100) : "";
  const type = params.type === "PERSONAL" || params.type === "BUSINESS" ? params.type : undefined;
  const invalidType = params.type && params.type !== "ALL" && !type;
  const contacts = invalidType ? [] : await listContacts(prisma, session.user.id, search, type);
  return <div className="space-y-7 py-8 sm:py-10">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-3xl font-semibold">Contacts</h1><p className="mt-2 text-sm text-muted-foreground">People and businesses in your debt ledger.</p></div><Link href="/contacts/new" className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">Add contact</Link></div>
    <form className="flex flex-wrap items-end gap-3">
      <label className="space-y-1 text-sm">Search by name<input name="search" defaultValue={search} maxLength={100} className="block h-10 rounded-lg border bg-background px-3" /></label>
      <label className="space-y-1 text-sm">Contact type<select name="type" defaultValue={type ?? "ALL"} className="block h-10 rounded-lg border bg-background px-3"><option value="ALL">All types</option><option value="PERSONAL">Personal</option><option value="BUSINESS">Business</option></select></label>
      <button className="h-10 rounded-lg border px-4 text-sm">Apply filters</button>
    </form>
    {invalidType && <p role="alert" className="text-sm text-destructive">Invalid contact type filter.</p>}
    {contacts.length === 0 ? <p className="rounded-2xl border border-dashed p-8 text-sm text-muted-foreground">No contacts found.</p> : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{contacts.map((contact) => <Link key={contact.id} href={`/contacts/${contact.id}`} className="rounded-2xl border bg-card p-5 hover:border-emerald-600"><h2 className="break-words font-semibold">{contact.name}</h2><p className="mt-1 text-sm text-muted-foreground">{contact.contactType === "PERSONAL" ? "Personal" : "Business"}{contact.archivedAt ? " · Archived" : ""}</p></Link>)}</div>}
  </div>;
}
