"use client";

import { useActionState, useId, useState } from "react";
import { updateDebtPreferencesAction } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/button";
import { FormFeedback } from "@/components/settings/feedback";
import { useUnsavedChanges } from "@/components/settings/use-unsaved-changes";
import { debtInterestPreferences, debtInterestPreferenceSchema, defaultDueDatePresets, interestCalculationMethods, interestCalculationMethodSchema } from "@/lib/settings";

type DebtSettings = {
  defaultDebtType: "RECEIVABLE" | "PAYABLE";
  defaultInterestType: keyof typeof debtInterestPreferences;
  defaultInterestRate: string | null;
  interestCalculationMethod: keyof typeof interestCalculationMethods;
  defaultDueDateDays: number | null;
};

const field = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring disabled:bg-muted disabled:text-muted-foreground";

function dueDateMode(days: number | null) {
  if (days === null) return "NONE";
  if ([7, 15, 30].includes(days)) return String(days);
  return "CUSTOM";
}

export function DebtPreferencesForm({ settings }: { settings: DebtSettings }) {
  const id = useId();
  const initial = {
    defaultDebtType: settings.defaultDebtType,
    defaultInterestType: settings.defaultInterestType,
    defaultInterestRate: settings.defaultInterestRate ?? "",
    interestCalculationMethod: settings.interestCalculationMethod,
    dueDateMode: dueDateMode(settings.defaultDueDateDays),
    customDays: settings.defaultDueDateDays && ![7, 15, 30].includes(settings.defaultDueDateDays) ? String(settings.defaultDueDateDays) : "10",
  };
  const [values, setValues] = useState(initial);
  const [state, action, pending] = useActionState(updateDebtPreferencesAction, { error: "" });
  const dirty = Object.keys(initial).some((key) => initial[key as keyof typeof initial] !== values[key as keyof typeof initial]);
  useUnsavedChanges(dirty);

  function update<K extends keyof typeof values>(key: K, value: (typeof values)[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  return <form action={action} className="mt-7 max-w-2xl space-y-6 rounded-2xl border border-border bg-card p-5 sm:p-7">
    <p className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">These defaults apply only to newly created debts. Existing debt records keep their own configuration and are never changed by updating preferences.</p>
    <div className="space-y-2">
      <label htmlFor={`${id}-type`} className="text-sm font-medium">Default debt type</label>
      <select id={`${id}-type`} name="defaultDebtType" value={values.defaultDebtType} onChange={(event) => update("defaultDebtType", event.target.value as DebtSettings["defaultDebtType"])} className={field}>
        <option value="RECEIVABLE">Receivable (money lent)</option>
        <option value="PAYABLE">Payable (money borrowed)</option>
      </select>
    </div>
    <div className="grid gap-5 sm:grid-cols-2">
      <div className="space-y-2">
        <label htmlFor={`${id}-interest-type`} className="text-sm font-medium">Default interest type</label>
        <select id={`${id}-interest-type`} name="defaultInterestType" value={values.defaultInterestType} onChange={(event) => { const parsed = debtInterestPreferenceSchema.safeParse(event.target.value); if (parsed.success) update("defaultInterestType", parsed.data); }} className={field}>
          {Object.entries(debtInterestPreferences).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div className="space-y-2">
        <label htmlFor={`${id}-interest-rate`} className="text-sm font-medium">Default interest rate (%)</label>
        <input id={`${id}-interest-rate`} name="defaultInterestRate" value={values.defaultInterestRate} onChange={(event) => update("defaultInterestRate", event.target.value)} disabled={values.defaultInterestType === "NONE"} inputMode="decimal" maxLength={32} placeholder={values.defaultInterestType === "NONE" ? "Not applicable" : "0–100"} className={field} />
        <p className="text-xs text-muted-foreground">Optional unless an interest type is selected. Allowed range: 0 to 100 with up to 6 decimal places.</p>
      </div>
    </div>
    <div className="space-y-2">
      <label htmlFor={`${id}-calc`} className="text-sm font-medium">Interest calculation method</label>
      <select id={`${id}-calc`} name="interestCalculationMethod" value={values.interestCalculationMethod} onChange={(event) => { const parsed = interestCalculationMethodSchema.safeParse(event.target.value); if (parsed.success) update("interestCalculationMethod", parsed.data); }} className={field}>
        {Object.entries(interestCalculationMethods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </div>
    <div className="space-y-2">
      <label htmlFor={`${id}-due`} className="text-sm font-medium">Default due date for new debts</label>
      <select id={`${id}-due`} name="defaultDueDateMode" value={values.dueDateMode} onChange={(event) => update("dueDateMode", event.target.value)} className={field}>
        {defaultDueDatePresets.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
      </select>
      {values.dueDateMode === "CUSTOM" && <input aria-label="Custom default due date in days" name="defaultDueDateCustomDays" type="number" min={1} max={3650} value={values.customDays} onChange={(event) => update("customDays", event.target.value)} required className={`${field} mt-2`} />}
      <p className="text-xs text-muted-foreground">The due date is calculated from the New debt start date default (today). You can still change or clear it on each debt.</p>
    </div>
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Allow overpayment</legend>
      <input type="hidden" name="allowOverpayment" value="false" />
      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        <input type="checkbox" disabled checked={false} readOnly aria-describedby={`${id}-overpayment-help`} />
        Overpayment is disabled
      </label>
      <p id={`${id}-overpayment-help`} className="text-xs text-muted-foreground">Overpayment is not supported by the current payment engine, so payments cannot exceed the outstanding balance.</p>
    </fieldset>
    <div className="rounded-xl border border-amber-300/70 bg-amber-50/70 px-4 py-3 text-xs leading-5 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
      The current debt engine supports no-interest debts only. Interest preferences are saved with safe validation for future support, but interest is not calculated or applied to any debt yet.
    </div>
    <FormFeedback state={state} dirty={dirty} />
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" disabled={pending || !dirty} className="h-10 px-4">{pending ? "Saving…" : "Save debt preferences"}</Button>
      <Button type="button" variant="outline" onClick={() => setValues(initial)} disabled={pending || !dirty} className="h-10 px-4">Cancel</Button>
    </div>
  </form>;
}
