import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import { ContactForm } from "@/components/contacts/contact-form";
import { requireSession } from "@/server/require-session";

export default function NewContactPage() {
  return <Suspense fallback={<p>Loading…</p>}><NewContact /></Suspense>;
}

async function NewContact() {
  await requireSession();
  return <div className="py-8"><h1 className="text-3xl font-semibold">Add contact</h1><ContactForm requestId={randomUUID()} /></div>;
}
