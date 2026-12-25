"use client";

import { useActionState, useId, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { changePasswordAction, updateSecurityPreferencesAction } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/button";
import { FormFeedback } from "@/components/settings/feedback";
import { useUnsavedChanges } from "@/components/settings/use-unsaved-changes";
import { authClient } from "@/lib/auth-client";
import { autoLogoutOptions } from "@/lib/settings";

const field = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring";

export function AutoLogoutForm({ initial }: { initial: number }) {
  const id = useId();
  const [value, setValue] = useState(String(initial));
  const [state, action, pending] = useActionState(updateSecurityPreferencesAction, { error: "" });
  const dirty = Number(value) !== initial;
  useUnsavedChanges(dirty);
  return <form action={action} className="space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-6">
    <div>
      <h2 className="text-lg font-semibold">Session management</h2>
      <p className="mt-1 text-sm text-muted-foreground">Automatically sign out after a period without authenticated activity. Enforced on the server.</p>
    </div>
    <div className="space-y-2">
      <label htmlFor={`${id}-autologout`} className="text-sm font-medium">Auto logout duration</label>
      <select id={`${id}-autologout`} name="autoLogoutMinutes" value={value} onChange={(event) => setValue(event.target.value)} className={field}>
        {autoLogoutOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
    <FormFeedback state={state} dirty={dirty} />
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" disabled={pending || !dirty} className="h-10 px-4">{pending ? "Saving…" : "Save auto logout"}</Button>
      <Button type="button" variant="outline" onClick={() => setValue(String(initial))} disabled={pending || !dirty} className="h-10 px-4">Cancel</Button>
    </div>
  </form>;
}

export function ChangePasswordForm() {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [dirty, setDirty] = useState(false);
  const [state, setState] = useState<{ error: string; success?: string }>({ error: "" });
  const [pending, startTransition] = useTransition();
  useUnsavedChanges(dirty);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    startTransition(async () => {
      const result = await changePasswordAction({ error: "" }, formData);
      setState(result);
      if (result.success) {
        formRef.current?.reset();
        setDirty(false);
      }
    });
  }

  return <form ref={formRef} onSubmit={submit} onChange={() => setDirty(true)} className="space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-6">
    <div>
      <h2 className="text-lg font-semibold">Change password</h2>
      <p className="mt-1 text-sm text-muted-foreground">Verify your current password first. New passwords must be 15–128 characters. Other active sessions are signed out after a change.</p>
    </div>
    <div className="space-y-2">
      <label htmlFor={`${id}-current`} className="text-sm font-medium">Current password</label>
      <input id={`${id}-current`} name="currentPassword" type="password" autoComplete="current-password" required maxLength={128} className={field} />
    </div>
    <div className="space-y-2">
      <label htmlFor={`${id}-new`} className="text-sm font-medium">New password</label>
      <input id={`${id}-new`} name="newPassword" type="password" autoComplete="new-password" required minLength={15} maxLength={128} className={field} />
    </div>
    <div className="space-y-2">
      <label htmlFor={`${id}-confirm`} className="text-sm font-medium">Confirm new password</label>
      <input id={`${id}-confirm`} name="confirmPassword" type="password" autoComplete="new-password" required minLength={15} maxLength={128} className={field} />
    </div>
    <FormFeedback state={state} dirty={dirty} />
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" disabled={pending || !dirty} className="h-10 px-4">{pending ? "Updating…" : "Change password"}</Button>
      <Button type="button" variant="outline" onClick={() => { formRef.current?.reset(); setDirty(false); }} disabled={pending || !dirty} className="h-10 px-4">Cancel</Button>
    </div>
  </form>;
}

export function SecuritySignOutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function signOut() {
    setError("");
    setPending(true);
    try {
      const result = await authClient.signOut();
      if (result.error) { setError("Unable to sign out. Please try again."); return; }
      router.replace("/login");
      router.refresh();
    } catch {
      setError("Unable to reach the sign-out service. Please try again.");
    } finally {
      setPending(false);
    }
  }
  return <div className="flex flex-wrap items-center gap-3">
    <Button type="button" variant="outline" onClick={signOut} disabled={pending} className="h-10 px-4">{pending ? "Signing out…" : "Sign out securely"}</Button>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}
