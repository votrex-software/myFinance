"use client";

import { useActionState, useId, useMemo, useState } from "react";
import { useTheme } from "next-themes";
import { updateGeneralAction } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/button";
import { FormFeedback } from "@/components/settings/feedback";
import { useUnsavedChanges } from "@/components/settings/use-unsaved-changes";
import { currencyPrecision } from "@/lib/accounts";
import { dateFormatSchema, dateFormats, formatDateValue, languageSchema, languages, themePreferenceSchema, themePreferences, validTimeZone } from "@/lib/settings";

type GeneralSettings = {
  defaultCurrency: string; timezone: string;
  dateFormat: keyof typeof dateFormats; language: keyof typeof languages; theme: keyof typeof themePreferences;
};

const field = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring";

export function GeneralForm({ settings }: { settings: GeneralSettings }) {
  const id = useId();
  const { setTheme } = useTheme();
  const initial = { defaultCurrency: settings.defaultCurrency, timezone: settings.timezone, dateFormat: settings.dateFormat, language: settings.language, theme: settings.theme };
  const [values, setValues] = useState(initial);
  const [state, action, pending] = useActionState(updateGeneralAction, { error: "" });
  const dirty = Object.keys(initial).some((key) => initial[key as keyof typeof initial] !== values[key as keyof typeof initial]);
  useUnsavedChanges(dirty);
  const timezones = useMemo(() => {
    let list: string[] = [];
    try { list = Intl.supportedValuesOf("timeZone"); } catch { list = ["UTC", "Asia/Yangon", "Europe/London", "America/New_York"]; }
    return [...new Set([settings.timezone, "Asia/Yangon", "UTC", ...list])].sort();
  }, [settings.timezone]);
  const currencyValid = currencyPrecision(values.defaultCurrency) !== undefined;
  const timezoneValid = validTimeZone(values.timezone);

  function update<K extends keyof typeof values>(key: K, value: (typeof values)[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function cancel() {
    setValues(initial);
    setTheme(initial.theme.toLowerCase());
  }

  return <form action={action} className="mt-7 max-w-2xl space-y-6 rounded-2xl border border-border bg-card p-5 sm:p-7">
    <div className="space-y-2">
      <label htmlFor={`${id}-currency`} className="text-sm font-medium">Default currency</label>
      <input id={`${id}-currency`} name="defaultCurrency" value={values.defaultCurrency} onChange={(event) => update("defaultCurrency", event.target.value.toUpperCase())} required maxLength={3} aria-invalid={!currencyValid} aria-describedby={`${id}-currency-help`} className={field} />
      <p id={`${id}-currency-help`} className="text-xs text-muted-foreground">Use a supported ISO currency code such as MMK or USD. Amounts are never converted or combined across currencies.</p>
      {!currencyValid && values.defaultCurrency.length === 3 && <p role="alert" className="text-sm text-destructive">Enter a supported ISO currency code.</p>}
      {currencyValid && <p className="text-xs text-muted-foreground">Format example: {new Intl.NumberFormat("en", { style: "currency", currency: values.defaultCurrency }).format(1234.5)}</p>}
    </div>
    <div className="space-y-2">
      <label htmlFor={`${id}-timezone`} className="text-sm font-medium">Timezone</label>
      <select id={`${id}-timezone`} name="timezone" value={values.timezone} onChange={(event) => update("timezone", event.target.value)} aria-invalid={!timezoneValid} className={field}>
        {timezones.map((zone) => <option key={zone} value={zone}>{zone}</option>)}
      </select>
      <p className="text-xs text-muted-foreground">Timestamps and date defaults use your selected timezone. Ledger calendar-date rules currently continue to use Asia/Yangon for consistency.</p>
      {!timezoneValid && <p role="alert" className="text-sm text-destructive">Select a valid IANA timezone.</p>}
    </div>
    <div className="grid gap-5 sm:grid-cols-2">
      <div className="space-y-2">
        <label htmlFor={`${id}-dateformat`} className="text-sm font-medium">Date format</label>
        <select id={`${id}-dateformat`} name="dateFormat" value={values.dateFormat} onChange={(event) => { const parsed = dateFormatSchema.safeParse(event.target.value); if (parsed.success) update("dateFormat", parsed.data); }} className={field}>
          {Object.entries(dateFormats).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <p className="text-xs text-muted-foreground">Example: {formatDateValue("2026-12-25", values.dateFormat, values.timezone)}</p>
      </div>
      <div className="space-y-2">
        <label htmlFor={`${id}-language`} className="text-sm font-medium">Language</label>
        <select id={`${id}-language`} name="language" value={values.language} onChange={(event) => { const parsed = languageSchema.safeParse(event.target.value); if (parsed.success) update("language", parsed.data); }} className={field}>
          {Object.entries(languages).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <p className="text-xs text-muted-foreground">Myanmar is prepared for localization; interface text remains English for now.</p>
      </div>
    </div>
    <div className="space-y-2">
      <label htmlFor={`${id}-theme`} className="text-sm font-medium">Theme</label>
      <select id={`${id}-theme`} name="theme" value={values.theme} onChange={(event) => { const parsed = themePreferenceSchema.safeParse(event.target.value); if (parsed.success) { update("theme", parsed.data); setTheme(parsed.data.toLowerCase()); } }} className={field}>
        {Object.entries(themePreferences).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <p className="text-xs text-muted-foreground">The theme previews immediately and is saved for this owner account.</p>
    </div>
    <FormFeedback state={state} dirty={dirty} />
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" disabled={pending || !dirty || !currencyValid || !timezoneValid} className="h-10 px-4">{pending ? "Saving…" : "Save general settings"}</Button>
      <Button type="button" variant="outline" onClick={cancel} disabled={pending || !dirty} className="h-10 px-4">Cancel</Button>
    </div>
  </form>;
}
