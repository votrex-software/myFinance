"use client";

import { useActionState, useId, useState } from "react";
import { updateNotificationPreferencesAction } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/button";
import { FormFeedback } from "@/components/settings/feedback";
import { useUnsavedChanges } from "@/components/settings/use-unsaved-changes";

type NotificationSettings = {
  enableDueDateReminders: boolean;
  reminderDaysBefore: number;
  enableDueTodayNotification: boolean;
  enableOverdueNotification: boolean;
};

const field = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring";

function scheduleMode(days: number) {
  return [1, 3, 7].includes(days) ? String(days) : "CUSTOM";
}

export function NotificationPreferencesForm({ settings }: { settings: NotificationSettings }) {
  const id = useId();
  const initial = {
    enableDueDateReminders: settings.enableDueDateReminders,
    enableDueTodayNotification: settings.enableDueTodayNotification,
    enableOverdueNotification: settings.enableOverdueNotification,
    schedule: scheduleMode(settings.reminderDaysBefore),
    customDays: [1, 3, 7].includes(settings.reminderDaysBefore) ? "5" : String(settings.reminderDaysBefore),
  };
  const [values, setValues] = useState(initial);
  const [state, action, pending] = useActionState(updateNotificationPreferencesAction, { error: "" });
  const dirty = Object.keys(initial).some((key) => initial[key as keyof typeof initial] !== values[key as keyof typeof values]);
  useUnsavedChanges(dirty);

  function update<K extends keyof typeof values>(key: K, value: (typeof values)[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  return <form action={action} className="mt-7 max-w-2xl space-y-6 rounded-2xl border border-border bg-card p-5 sm:p-7">
    <fieldset className="space-y-4">
      <legend className="text-base font-semibold">In-app notifications</legend>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="enableDueDateReminders" checked={values.enableDueDateReminders} onChange={(event) => update("enableDueDateReminders", event.target.checked)} className="mt-1 size-4" />
        <span><span className="block font-medium">Due date reminders</span><span className="block text-xs text-muted-foreground">Show upcoming due dates and reminder schedules in the notification center.</span></span>
      </label>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="enableDueTodayNotification" checked={values.enableDueTodayNotification} onChange={(event) => update("enableDueTodayNotification", event.target.checked)} className="mt-1 size-4" />
        <span><span className="block font-medium">Due today notification</span><span className="block text-xs text-muted-foreground">Include debts due today in upcoming notifications.</span></span>
      </label>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="enableOverdueNotification" checked={values.enableOverdueNotification} onChange={(event) => update("enableOverdueNotification", event.target.checked)} className="mt-1 size-4" />
        <span><span className="block font-medium">Overdue notification</span><span className="block text-xs text-muted-foreground">Show overdue debts and overdue reminders.</span></span>
      </label>
    </fieldset>
    <div className="space-y-2">
      <label htmlFor={`${id}-schedule`} className="text-sm font-medium">Reminder schedule</label>
      <select id={`${id}-schedule`} name="reminderSchedule" value={values.schedule} onChange={(event) => update("schedule", event.target.value)} className={field}>
        <option value="1">1 day before</option>
        <option value="3">3 days before</option>
        <option value="7">7 days before</option>
        <option value="CUSTOM">Custom</option>
      </select>
      {values.schedule === "CUSTOM" && <input aria-label="Custom reminder days before due date" name="reminderDaysCustom" type="number" min={1} max={365} value={values.customDays} onChange={(event) => update("customDays", event.target.value)} required className={`${field} mt-2`} />}
      <p className="text-xs text-muted-foreground">The default schedule guides due-date-based reminders. Paid debts are never included in notifications.</p>
    </div>
    <div className="space-y-2 rounded-xl border border-border bg-muted/40 px-4 py-3 text-xs leading-5 text-muted-foreground">
      <p className="font-medium text-foreground">Notification channels</p>
      <p>In-app notification center: available and evaluated in Asia/Yangon when pages open.</p>
      <p>Email: not configured. Push notifications: not implemented. No background scheduler sends external messages.</p>
    </div>
    <FormFeedback state={state} dirty={dirty} />
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" disabled={pending || !dirty} className="h-10 px-4">{pending ? "Saving…" : "Save notification settings"}</Button>
      <Button type="button" variant="outline" onClick={() => setValues(initial)} disabled={pending || !dirty} className="h-10 px-4">Cancel</Button>
    </div>
  </form>;
}
