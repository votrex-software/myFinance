"use client";

import { useActionState } from "react";
import { updateEmailPreferencesAction } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/button";
import type { SettingsView } from "@/server/settings";

export function EmailPreferencesForm({ settings }: { settings: Pick<SettingsView,
  "enablePaymentEmails" | "enableReceivableEmails" | "enablePayableEmails" | "defaultSendPaymentReceipt" | "emailSenderDisplayName" | "emailReplyTo"
> }) {
  const [state, action, pending] = useActionState(updateEmailPreferencesAction, { error: "" });
  const checks = [
    ["enablePaymentEmails", "Enable payment email notifications"],
    ["enableReceivableEmails", "Enable receivable payment emails"],
    ["enablePayableEmails", "Enable payable payment emails"],
    ["defaultSendPaymentReceipt", "Default to sending payment receipts"],
  ] as const;
  return <form action={action} className="mt-7 max-w-2xl space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-7">
    <h3 className="font-semibold">Email notification settings</h3>
    <p className="text-sm text-muted-foreground">Payment details are sent to the debt contact through Resend when email delivery is configured.</p>
    {checks.map(([name, label]) => <label key={name} className="flex items-center gap-3 text-sm"><input type="checkbox" name={name} defaultChecked={settings[name]} />{label}</label>)}
    <label className="block text-sm">Sender display name<input className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-3" name="emailSenderDisplayName" defaultValue={settings.emailSenderDisplayName ?? ""} maxLength={100} /></label>
    <label className="block text-sm">Reply-to email address<input className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-3" name="emailReplyTo" type="email" defaultValue={settings.emailReplyTo ?? ""} maxLength={254} /></label>
    {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
    {state.success && <p role="status" className="text-sm">{state.success}</p>}
    <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save email settings"}</Button>
  </form>;
}
