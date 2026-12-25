"use client";

import { useActionState, useId, useState } from "react";
import { updatePaymentReceiptPreferencesAction } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/button";
import { FormFeedback } from "@/components/settings/feedback";
import { useUnsavedChanges } from "@/components/settings/use-unsaved-changes";
import { formatAccountAmount } from "@/lib/accounts";
import { paymentMethods } from "@/lib/payments";
import { formatDateValue } from "@/lib/settings";

type ReceiptSettings = {
  defaultCurrency: string;
  timezone: string;
  dateFormat: "DD_MM_YYYY" | "MM_DD_YYYY" | "YYYY_MM_DD";
  defaultPaymentMethod: keyof typeof paymentMethods;
  receiptPrefix: string;
  autoGenerateReceiptNumber: boolean;
  receiptDisplayName: string | null;
  receiptContactInformation: string | null;
  receiptFooterMessage: string | null;
};

const field = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring";

export function PaymentReceiptForm({ settings }: { settings: ReceiptSettings }) {
  const id = useId();
  const initial = {
    defaultPaymentMethod: settings.defaultPaymentMethod,
    receiptPrefix: settings.receiptPrefix,
    autoGenerateReceiptNumber: settings.autoGenerateReceiptNumber,
    receiptDisplayName: settings.receiptDisplayName ?? "",
    receiptContactInformation: settings.receiptContactInformation ?? "",
    receiptFooterMessage: settings.receiptFooterMessage ?? "",
  };
  const [values, setValues] = useState(initial);
  const [state, action, pending] = useActionState(updatePaymentReceiptPreferencesAction, { error: "" });
  const dirty = Object.keys(initial).some((key) => initial[key as keyof typeof initial] !== values[key as keyof typeof values]);
  useUnsavedChanges(dirty);

  function update<K extends keyof typeof values>(key: K, value: (typeof values)[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  const prefix = /^[A-Z0-9-]{1,12}$/.test(values.receiptPrefix) ? values.receiptPrefix : "PAY";
  const today = formatDateValue(new Date(), settings.dateFormat, settings.timezone);

  return <div className="mt-7 grid gap-7 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
    <form action={action} className="max-w-2xl space-y-6 rounded-2xl border border-border bg-card p-5 sm:p-7">
      <div className="space-y-2">
        <label htmlFor={`${id}-method`} className="text-sm font-medium">Default payment method</label>
        <select id={`${id}-method`} name="defaultPaymentMethod" value={values.defaultPaymentMethod} onChange={(event) => update("defaultPaymentMethod", event.target.value as ReceiptSettings["defaultPaymentMethod"])} className={field}>
          {Object.entries(paymentMethods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <p className="text-xs text-muted-foreground">Used as the default when recording a new payment.</p>
      </div>
      <fieldset className="space-y-4">
        <legend className="text-base font-semibold">Receipt configuration</legend>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <label htmlFor={`${id}-prefix`} className="text-sm font-medium">Receipt prefix</label>
            <input id={`${id}-prefix`} name="receiptPrefix" value={values.receiptPrefix} onChange={(event) => update("receiptPrefix", event.target.value.toUpperCase())} required maxLength={12} pattern="[A-Z0-9-]+" className={field} />
            <p className="text-xs text-muted-foreground">1–12 uppercase letters, digits, or hyphens.</p>
          </div>
          <label className="flex items-start gap-3 pt-6 text-sm">
            <input type="checkbox" name="autoGenerateReceiptNumber" checked={values.autoGenerateReceiptNumber} onChange={(event) => update("autoGenerateReceiptNumber", event.target.checked)} className="mt-1 size-4" />
            <span><span className="block font-medium">Automatic receipt number</span><span className="block text-xs text-muted-foreground">Generate a unique number for each new payment.</span></span>
          </label>
        </div>
        <div className="space-y-2">
          <label htmlFor={`${id}-display`} className="text-sm font-medium">Business or personal display name</label>
          <input id={`${id}-display`} name="receiptDisplayName" value={values.receiptDisplayName} onChange={(event) => update("receiptDisplayName", event.target.value)} maxLength={120} className={field} />
        </div>
        <div className="space-y-2">
          <label htmlFor={`${id}-contact`} className="text-sm font-medium">Contact information</label>
          <textarea id={`${id}-contact`} name="receiptContactInformation" value={values.receiptContactInformation} onChange={(event) => update("receiptContactInformation", event.target.value)} maxLength={500} className={`${field} h-24 py-2`} />
        </div>
        <div className="space-y-2">
          <label htmlFor={`${id}-footer`} className="text-sm font-medium">Receipt footer message</label>
          <input id={`${id}-footer`} name="receiptFooterMessage" value={values.receiptFooterMessage} onChange={(event) => update("receiptFooterMessage", event.target.value)} maxLength={300} className={field} />
        </div>
      </fieldset>
      <p className="text-xs text-muted-foreground">Receipt settings are snapshotted on each new receipt. Changing these settings never changes historical receipts or payment records.</p>
      <FormFeedback state={state} dirty={dirty} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || !dirty} className="h-10 px-4">{pending ? "Saving…" : "Save payment settings"}</Button>
        <Button type="button" variant="outline" onClick={() => setValues(initial)} disabled={pending || !dirty} className="h-10 px-4">Cancel</Button>
      </div>
    </form>
    <section aria-label="Receipt preview" className="receipt-print-area h-fit rounded-2xl border bg-white p-5 text-slate-900 sm:p-6">
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <p className="text-xs font-semibold tracking-[0.16em] text-slate-500 uppercase">Receipt preview</p>
          <h2 className="mt-1 text-lg font-semibold">{values.receiptDisplayName.trim() || "Your display name"}</h2>
          {values.receiptContactInformation.trim() && <p className="mt-1 whitespace-pre-line text-xs text-slate-500">{values.receiptContactInformation}</p>}
        </div>
        <div className="text-right text-xs text-slate-500">
          <p className="font-mono text-sm font-semibold text-slate-900">{prefix}-20261225-0001</p>
          <p className="mt-1">{today}</p>
        </div>
      </div>
      <dl className="mt-4 space-y-3 text-sm">
        <div className="flex justify-between gap-3"><dt className="text-slate-500">Payment reference</dt><dd className="font-mono text-xs">#sample-payment</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-slate-500">Amount</dt><dd className="font-semibold">{formatAccountAmount("10000", settings.defaultCurrency)}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-slate-500">Method</dt><dd>{paymentMethods[values.defaultPaymentMethod]}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-slate-500">Status</dt><dd>Paid</dd></div>
      </dl>
      <p className="mt-4 border-t border-slate-200 pt-4 text-xs text-slate-500">{values.receiptFooterMessage.trim() || "Thank you for your payment."}</p>
      <div className="mt-5 print:hidden">
        <Button type="button" variant="outline" onClick={() => window.print()}>Print preview</Button>
      </div>
    </section>
  </div>;
}
