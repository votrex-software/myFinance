"use client";

import Link from "next/link";
import { useActionState, useId, useState } from "react";
import { createDebtAction, updateDebtAction } from "@/app/(app)/debts/actions";
import { Button } from "@/components/ui/button";
import type { DebtEditInput } from "@/lib/debts";

type ContactOption = { id: string; name: string };
type ExistingDebt = DebtEditInput & { id: string; updatedAt: string };
const field = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring";

export function DebtForm({ debt, requestId, contacts, today, defaults }: { debt?: ExistingDebt; requestId?: string; contacts?: ContactOption[]; today?: string; defaults?: { debtType?: "RECEIVABLE" | "PAYABLE"; currency?: string; dueDate?: string } }) {
  const id = useId();
  const [state, action, pending] = useActionState(debt ? updateDebtAction.bind(null, debt.id) : createDebtAction, { error: "" });
  const [values, setValues] = useState({
    contactId: "", debtType: defaults?.debtType ?? "RECEIVABLE", principalAmount: "", currency: defaults?.currency ?? "MMK",
    title: debt?.title ?? "", startDate: debt?.startDate ?? today ?? "", dueDate: debt?.dueDate ?? defaults?.dueDate ?? "", notes: debt?.notes ?? "",
  });
  function change(name: keyof typeof values, value: string) {
    setValues((current) => ({ ...current, [name]: value }));
  }
  return (
    <form action={action} className="mt-7 max-w-xl space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-7">
      {debt ? <input type="hidden" name="updatedAt" value={debt.updatedAt} /> : <input type="hidden" name="requestId" value={requestId} />}
      {!debt && <>
        <div className="space-y-2"><label className="text-sm font-medium" htmlFor={`${id}-contact`}>Contact</label><select required id={`${id}-contact`} name="contactId" value={values.contactId} onChange={(event) => change("contactId", event.target.value)} className={field}><option value="" disabled>Select contact</option>{contacts?.map((contact) => <option key={contact.id} value={contact.id}>{contact.name}</option>)}</select></div>
        <div className="space-y-2"><label className="text-sm font-medium" htmlFor={`${id}-type`}>Debt type</label><select id={`${id}-type`} name="debtType" value={values.debtType} onChange={(event) => change("debtType", event.target.value)} className={field}><option value="RECEIVABLE">Receivable (I lent money)</option><option value="PAYABLE">Payable (I borrowed money)</option></select></div>
        <div className="space-y-2"><label className="text-sm font-medium" htmlFor={`${id}-amount`}>Original principal</label><input id={`${id}-amount`} name="principalAmount" value={values.principalAmount} onChange={(event) => change("principalAmount", event.target.value)} inputMode="decimal" required className={field} /></div>
        <div className="space-y-2"><label className="text-sm font-medium" htmlFor={`${id}-currency`}>Currency</label><input id={`${id}-currency`} name="currency" value={values.currency} onChange={(event) => change("currency", event.target.value)} required maxLength={3} className={field} /></div>
        <p className="text-xs text-muted-foreground">Contact, direction, principal and currency cannot be changed after creation. Review them carefully.</p>
      </>}
      <div className="space-y-2"><label className="text-sm font-medium" htmlFor={`${id}-title`}>Title</label><input id={`${id}-title`} name="title" value={values.title} onChange={(event) => change("title", event.target.value)} maxLength={200} required className={field} /></div>
      <div className="space-y-2"><label className="text-sm font-medium" htmlFor={`${id}-start`}>Start date</label><input id={`${id}-start`} name="startDate" type="date" value={values.startDate} onChange={(event) => change("startDate", event.target.value)} required className={field} /></div>
      <div className="space-y-2"><label className="text-sm font-medium" htmlFor={`${id}-due`}>Due date (optional)</label><input id={`${id}-due`} name="dueDate" type="date" value={values.dueDate} onChange={(event) => change("dueDate", event.target.value)} className={field} /></div>
      {debt && <p className="text-xs text-muted-foreground">Changing or removing the due date cancels pending due-date-based reminders; custom reminders remain.</p>}
      <div className="space-y-2"><label className="text-sm font-medium" htmlFor={`${id}-notes`}>Notes (optional)</label><textarea id={`${id}-notes`} name="notes" value={values.notes} onChange={(event) => change("notes", event.target.value)} maxLength={2000} className={`${field} h-24 py-2`} /></div>
      <p className="text-xs text-muted-foreground">No interest is applied. Outstanding balances account for valid payments.</p>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <div className="flex items-center gap-4"><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save debt"}</Button><Link href={debt ? `/debts/${debt.id}` : "/debts"} className="text-sm underline">Cancel</Link></div>
    </form>
  );
}
