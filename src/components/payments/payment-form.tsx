"use client";

import Link from "next/link";
import { useActionState, useId, useState } from "react";
import { createPaymentAction, updatePaymentAction } from "@/app/(app)/debts/[id]/payments/actions";
import { Button } from "@/components/ui/button";
import { paymentMethods, paymentMethodSchema, transactionIdRequired, type PaymentInput } from "@/lib/payments";

type ExistingPayment = PaymentInput & { id: string; updatedAt: string };
const field = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring";

export function PaymentForm({ debtId, currency, today, requestId, payment, defaultPaymentMethod, defaultSendEmail = false, emailEnabled = false }: { debtId: string; currency: string; today?: string; requestId?: string; payment?: ExistingPayment; defaultPaymentMethod?: PaymentInput["paymentMethod"]; defaultSendEmail?: boolean; emailEnabled?: boolean }) {
  const id = useId();
  const [values, setValues] = useState<PaymentInput>(payment ?? { amount: "", paymentDate: today ?? "", paymentMethod: defaultPaymentMethod ?? "CASH", transactionId: "", referenceNumber: "", notes: "" });
  const [state, action, pending] = useActionState(payment ? updatePaymentAction.bind(null, debtId, payment.id) : createPaymentAction.bind(null, debtId), { error: "" });
  function change(name: Exclude<keyof PaymentInput, "paymentMethod">, value: string) {
    setValues((current) => ({ ...current, [name]: value }));
  }
  return <form action={action} className="mt-7 max-w-xl space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-7">
    {payment ? <input type="hidden" name="updatedAt" value={payment.updatedAt} /> : <input type="hidden" name="requestId" value={requestId} />}
    <div className="space-y-2"><label className="text-sm font-medium" htmlFor={`${id}-amount`}>Amount ({currency})</label><input id={`${id}-amount`} name="amount" inputMode="decimal" value={values.amount} onChange={(event) => change("amount", event.target.value)} required className={field} /></div>
    <div className="space-y-2"><label className="text-sm font-medium" htmlFor={`${id}-date`}>Payment date</label><input id={`${id}-date`} name="paymentDate" type="date" value={values.paymentDate} onChange={(event) => change("paymentDate", event.target.value)} required className={field} /></div>
    <div className="space-y-2"><label className="text-sm font-medium" htmlFor={`${id}-method`}>Payment method</label><select id={`${id}-method`} name="paymentMethod" value={values.paymentMethod} onChange={(event) => { const result = paymentMethodSchema.safeParse(event.target.value); if (result.success) setValues((current) => ({ ...current, paymentMethod: result.data })); }} className={field}>{Object.entries(paymentMethods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
    <div className="space-y-2"><label className="text-sm font-medium" htmlFor={`${id}-transaction`}>Transaction ID {transactionIdRequired(values.paymentMethod) ? "(required)" : "(optional)"}</label><input id={`${id}-transaction`} name="transactionId" value={values.transactionId} onChange={(event) => change("transactionId", event.target.value)} maxLength={200} required={transactionIdRequired(values.paymentMethod)} className={field} aria-describedby={`${id}-transaction-help`} /><p id={`${id}-transaction-help`} className="text-xs text-muted-foreground">{transactionIdRequired(values.paymentMethod) ? "Enter the transaction ID from the completed bank transfer or mobile wallet payment." : "Optional external transaction identifier from the completed payment."}</p></div>
    <div className="space-y-2"><label className="text-sm font-medium" htmlFor={`${id}-reference`}>Reference number (optional)</label><input id={`${id}-reference`} name="referenceNumber" value={values.referenceNumber} onChange={(event) => change("referenceNumber", event.target.value)} maxLength={200} className={field} /></div>
    <div className="space-y-2"><label className="text-sm font-medium" htmlFor={`${id}-notes`}>Notes (optional)</label><textarea id={`${id}-notes`} name="notes" value={values.notes} onChange={(event) => change("notes", event.target.value)} maxLength={2000} className={`${field} h-24 py-2`} /></div>
    {!payment && <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="sendEmail" defaultChecked={defaultSendEmail} />Send payment confirmation email</label>}
    {!payment && !emailEnabled && <p className="text-xs text-muted-foreground">Email delivery is disabled on the server. Requested emails will be recorded as skipped.</p>}
    <p className="text-xs text-muted-foreground">Payments count immediately, including future-dated entries. They do not change account balances.</p>
    {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
    <div className="flex items-center gap-4"><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save payment"}</Button><Link href={payment ? `/debts/${debtId}/payments/${payment.id}` : `/debts/${debtId}`} className="text-sm underline">Cancel</Link></div>
  </form>;
}
