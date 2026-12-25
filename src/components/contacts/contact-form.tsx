"use client";

import Link from "next/link";
import { useActionState, useId, useState } from "react";
import { createContactAction, updateContactAction } from "@/app/(app)/contacts/actions";
import { Button } from "@/components/ui/button";
import type { ContactInput } from "@/lib/contacts";

const field = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring";

export function ContactForm({ contact, requestId }: { contact?: ContactInput & { id: string }; requestId?: string }) {
  const id = useId();
  const [state, action, pending] = useActionState(contact ? updateContactAction.bind(null, contact.id) : createContactAction, { error: "" });
  const [values, setValues] = useState<ContactInput>(contact ?? { name: "", contactType: "PERSONAL", phoneNumber: "", email: "", address: "", notes: "" });
  function change(name: Exclude<keyof ContactInput, "contactType">, value: string) {
    setValues((current) => ({ ...current, [name]: value }));
  }
  return (
    <form action={action} className="mt-7 max-w-xl space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-7">
      {!contact && <input type="hidden" name="requestId" value={requestId} />}
      <div className="space-y-2"><label className="text-sm font-medium" htmlFor={`${id}-name`}>Name</label><input id={`${id}-name`} name="name" value={values.name} onChange={(event) => change("name", event.target.value)} required maxLength={100} className={field} /></div>
      <div className="space-y-2"><label className="text-sm font-medium" htmlFor={`${id}-type`}>Contact type</label><select id={`${id}-type`} name="contactType" value={values.contactType} onChange={(event) => { const type = event.target.value; if (type === "PERSONAL" || type === "BUSINESS") setValues((current) => ({ ...current, contactType: type })); }} className={field}><option value="PERSONAL">Personal</option><option value="BUSINESS">Business</option></select></div>
      <div className="space-y-2"><label className="text-sm font-medium" htmlFor={`${id}-phone`}>Phone number (optional)</label><input id={`${id}-phone`} name="phoneNumber" type="tel" value={values.phoneNumber} onChange={(event) => change("phoneNumber", event.target.value)} maxLength={50} className={field} /></div>
      <div className="space-y-2"><label className="text-sm font-medium" htmlFor={`${id}-email`}>Email (optional)</label><input id={`${id}-email`} name="email" type="email" value={values.email} onChange={(event) => change("email", event.target.value)} maxLength={254} className={field} /></div>
      <div className="space-y-2"><label className="text-sm font-medium" htmlFor={`${id}-address`}>Address (optional)</label><textarea id={`${id}-address`} name="address" value={values.address} onChange={(event) => change("address", event.target.value)} maxLength={500} className={`${field} h-20 py-2`} /></div>
      <div className="space-y-2"><label className="text-sm font-medium" htmlFor={`${id}-notes`}>Notes (optional)</label><textarea id={`${id}-notes`} name="notes" value={values.notes} onChange={(event) => change("notes", event.target.value)} maxLength={2000} className={`${field} h-24 py-2`} /></div>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <div className="flex items-center gap-4"><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save contact"}</Button><Link href={contact ? `/contacts/${contact.id}` : "/contacts"} className="text-sm underline">Cancel</Link></div>
    </form>
  );
}
