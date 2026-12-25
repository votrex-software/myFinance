import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { ContactForm } from "@/components/contacts/contact-form";
import { getContact } from "@/server/contacts";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

export default function EditContactPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<p>Loading contact…</p>}><EditContact params={params} /></Suspense>;
}

async function EditContact({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const contact = await getContact(prisma, session.user.id, id);
  if (!contact) notFound();
  const input = { id, name: contact.name, contactType: contact.contactType, phoneNumber: contact.phoneNumber ?? "", email: contact.email ?? "", address: contact.address ?? "", notes: contact.notes ?? "" };
  return <div className="py-8"><h1 className="text-3xl font-semibold">Edit contact</h1><ContactForm key={JSON.stringify(input)} contact={input} /></div>;
}
