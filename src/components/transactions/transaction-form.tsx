"use client";

import { useActionState, useId, useState } from "react";
import Link from "next/link";
import { createTransactionAction, updateTransactionAction } from "@/app/(app)/transactions/actions";
import { Button } from "@/components/ui/button";
import { transactionTypes, type TransactionInput } from "@/lib/transactions";

type AccountOption = { id: string; name: string; currency: string; archived: boolean };
type CategoryOption = { id: string; name: string; type: "INCOME" | "EXPENSE"; archived: boolean };
type TransactionFormValue = TransactionInput & { id: string; updatedAt: string };
const fieldClass = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function TransactionForm({ accounts, categories, today, transaction, requestId }: {
  accounts: AccountOption[];
  categories: CategoryOption[];
  today: string;
} & ({ transaction: TransactionFormValue; requestId?: never } | { transaction?: never; requestId: string })) {
  const formId = useId();
  const [state, action, pending] = useActionState(
    transaction ? updateTransactionAction.bind(null, transaction.id) : createTransactionAction,
    { error: "" },
  );
  const [type, setType] = useState<TransactionInput["type"]>(transaction?.type ?? "EXPENSE");
  const [accountId, setAccountId] = useState(transaction?.accountId ?? accounts.find((account) => !account.archived)?.id ?? "");
  const [destinationId, setDestinationId] = useState(transaction?.destinationAccountId ?? "");
  const [categoryId, setCategoryId] = useState(transaction?.categoryId ?? "");
  const [amount, setAmount] = useState(transaction?.amount ?? "");
  const [rate, setRate] = useState(transaction?.exchangeRate ?? "");
  const [date, setDate] = useState(transaction?.date ?? today);
  const [description, setDescription] = useState(transaction?.description ?? "");
  const [notes, setNotes] = useState(transaction?.notes ?? "");
  const source = accounts.find((account) => account.id === accountId);
  const destination = accounts.find((account) => account.id === destinationId);
  const crossCurrency = type === "TRANSFER" && source && destination && source.currency !== destination.currency;

  return (
    <form action={action} className="mt-7 max-w-2xl space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-7">
      {transaction && <input type="hidden" name="updatedAt" value={transaction.updatedAt} />}
      {!transaction && <input type="hidden" name="requestId" value={requestId} />}
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <label htmlFor={`${formId}-type`} className="text-sm font-medium">Type</label>
          <select id={`${formId}-type`} name="type" value={type} onChange={(event) => {
            const value = transactionTypes.find((item) => item === event.target.value);
            if (value) { setType(value); setCategoryId(""); }
          }} className={fieldClass}>
            <option value="INCOME">Income</option><option value="EXPENSE">Expense</option><option value="TRANSFER">Transfer</option>
          </select>
        </div>
        <div className="space-y-2">
          <label htmlFor={`${formId}-date`} className="text-sm font-medium">Transaction date</label>
          <input id={`${formId}-date`} name="date" type="date" value={date} onChange={(event) => setDate(event.target.value)} required className={fieldClass} />
        </div>
        <div className="space-y-2">
          <label htmlFor={`${formId}-account`} className="text-sm font-medium">{type === "TRANSFER" ? "Source account" : "Account"}</label>
          <select id={`${formId}-account`} name="accountId" value={accountId} onChange={(event) => setAccountId(event.target.value)} required className={fieldClass}>
            <option value="">Select an account</option>
            {accounts.filter((account) => !account.archived || account.id === transaction?.accountId).map((account) => (
              <option key={account.id} value={account.id}>{account.name} · {account.currency}{account.archived ? " · Archived" : ""}</option>
            ))}
          </select>
        </div>
        {type === "TRANSFER" ? (
          <div className="space-y-2">
            <label htmlFor={`${formId}-destination`} className="text-sm font-medium">Destination account</label>
            <select id={`${formId}-destination`} name="destinationAccountId" value={destinationId} onChange={(event) => setDestinationId(event.target.value)} required className={fieldClass}>
              <option value="">Select an account</option>
              {accounts.filter((account) => account.id !== accountId && (!account.archived || account.id === transaction?.destinationAccountId)).map((account) => (
                <option key={account.id} value={account.id}>{account.name} · {account.currency}{account.archived ? " · Archived" : ""}</option>
              ))}
            </select>
          </div>
        ) : (
          <div className="space-y-2">
            <label htmlFor={`${formId}-category`} className="text-sm font-medium">Category (optional)</label>
            <select id={`${formId}-category`} name="categoryId" value={categoryId} onChange={(event) => setCategoryId(event.target.value)} className={fieldClass}>
              <option value="">No category</option>
              {categories.filter((category) => category.type === type && (!category.archived || category.id === transaction?.categoryId)).map((category) => (
                <option key={category.id} value={category.id}>{category.name}{category.archived ? " · Archived" : ""}</option>
              ))}
            </select>
          </div>
        )}
        <div className="space-y-2">
          <label htmlFor={`${formId}-amount`} className="text-sm font-medium">Amount{source ? ` (${source.currency})` : ""}</label>
          <input id={`${formId}-amount`} name="amount" value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" maxLength={64} required className={fieldClass} />
        </div>
        {crossCurrency && (
          <div className="space-y-2">
            <label htmlFor={`${formId}-rate`} className="text-sm font-medium">Exchange rate</label>
            <input id={`${formId}-rate`} name="exchangeRate" value={rate} onChange={(event) => setRate(event.target.value)} inputMode="decimal" maxLength={64} required className={fieldClass} aria-describedby={`${formId}-rate-help`} />
            <p id={`${formId}-rate-help`} className="text-xs text-muted-foreground">1 {source.currency} = rate × {destination.currency}. The destination amount is rounded half-up.</p>
          </div>
        )}
      </div>
      <div className="space-y-2">
        <label htmlFor={`${formId}-description`} className="text-sm font-medium">Description</label>
        <input id={`${formId}-description`} name="description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={200} className={fieldClass} />
      </div>
      <div className="space-y-2">
        <label htmlFor={`${formId}-notes`} className="text-sm font-medium">Notes</label>
        <textarea id={`${formId}-notes`} name="notes" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={2000} rows={3} className={`${fieldClass} h-auto py-3`} />
      </div>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <div className="flex items-center gap-4">
        <Button type="submit" disabled={pending} className="h-10 px-4">{pending ? "Saving…" : "Save transaction"}</Button>
        <Link href={transaction ? `/transactions/${transaction.id}` : "/transactions"} className="text-sm text-muted-foreground underline-offset-4 hover:underline">Cancel</Link>
      </div>
    </form>
  );
}
