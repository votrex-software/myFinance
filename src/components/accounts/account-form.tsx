"use client";

import { useActionState, useId, useState } from "react";
import Link from "next/link";
import { accountTypeSchema, accountTypes, type AccountInput } from "@/lib/accounts";
import { createAccountAction, updateAccountAction } from "@/app/(app)/accounts/actions";
import { Button } from "@/components/ui/button";

const fieldClass = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring read-only:bg-muted";

export function AccountForm({ account, defaultCurrency }: { account?: AccountInput & { id: string; hasHistory: boolean }; defaultCurrency?: string }) {
  const formId = useId();
  const [state, action, pending] = useActionState(
    account ? updateAccountAction.bind(null, account.id) : createAccountAction,
    { error: "" },
  );
  const [name, setName] = useState(account?.name ?? "");
  const [type, setType] = useState<AccountInput["type"]>(account?.type ?? "CASH");
  const [currency, setCurrency] = useState(account?.currency ?? defaultCurrency ?? "MMK");
  const [openingBalance, setOpeningBalance] = useState(account?.openingBalance ?? "0");

  return (
    <form action={action} className="mt-7 max-w-xl space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-7">
      <div className="space-y-2">
        <label htmlFor={`${formId}-name`} className="text-sm font-medium">Account name</label>
        <input id={`${formId}-name`} name="name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={100} className={fieldClass} />
      </div>
      <div className="space-y-2">
        <label htmlFor={`${formId}-type`} className="text-sm font-medium">Account type</label>
        <select id={`${formId}-type`} name="type" value={type} onChange={(event) => {
          const value = accountTypeSchema.safeParse(event.target.value);
          if (value.success) setType(value.data);
        }} className={fieldClass}>
          {Object.entries(accountTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div className="space-y-2">
        <label htmlFor={`${formId}-currency`} className="text-sm font-medium">Currency code</label>
        <input id={`${formId}-currency`} name="currency" value={currency} onChange={(event) => setCurrency(event.target.value.toUpperCase())} required maxLength={3} readOnly={account?.hasHistory} className={fieldClass} aria-describedby={`${formId}-currency-help`} />
        <p id={`${formId}-currency-help`} className="text-xs text-muted-foreground">Use a supported ISO currency code, such as MMK or USD.</p>
      </div>
      <div className="space-y-2">
        <label htmlFor={`${formId}-openingBalance`} className="text-sm font-medium">Opening balance</label>
        <input id={`${formId}-openingBalance`} name="openingBalance" value={openingBalance} onChange={(event) => setOpeningBalance(event.target.value)} required maxLength={64} inputMode="decimal" readOnly={account?.hasHistory} className={fieldClass} aria-describedby={`${formId}-balance-help`} />
        <p id={`${formId}-balance-help`} className="text-xs text-muted-foreground">
          {account?.hasHistory ? "Currency and opening balance are locked because this account has transaction history." : "Use a minus sign for an existing debt. MMK amounts must be whole kyat."}
        </p>
      </div>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <div className="flex items-center gap-4">
        <Button type="submit" disabled={pending} className="h-10 px-4">{pending ? "Saving…" : "Save account"}</Button>
        <Link href={account ? `/accounts/${account.id}` : "/accounts"} className="text-sm text-muted-foreground underline-offset-4 hover:underline">Cancel</Link>
      </div>
    </form>
  );
}
