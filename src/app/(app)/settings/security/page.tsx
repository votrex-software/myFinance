import { Suspense } from "react";
import { AutoLogoutForm, ChangePasswordForm, SecuritySignOutButton } from "@/components/settings/security-forms";
import { formatDateTimeValue } from "@/lib/settings";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";
import { getSecurityOverview, getSettings } from "@/server/settings";

export default function SecuritySettingsPage() {
  return <Suspense fallback={<p>Loading security settings…</p>}><SecuritySettings /></Suspense>;
}

async function SecuritySettings() {
  const session = await requireSession();
  const [settings, overview] = await Promise.all([
    getSettings(prisma, session.user.id),
    getSecurityOverview(prisma, session.user.id, session.session.id),
  ]);
  const format = (value: Date | string) => formatDateTimeValue(value, settings.dateFormat, settings.timezone);
  return <section className="space-y-6">
    <div>
      <h2 className="text-2xl font-semibold">Security</h2>
      <p className="mt-2 text-sm text-muted-foreground">Password, session, and account security information for your owner account.</p>
    </div>
    <section className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6" aria-labelledby="account-security-heading">
      <div>
        <h2 id="account-security-heading" className="text-lg font-semibold">Account security</h2>
        <p className="mt-1 text-sm text-muted-foreground">Current account details and sign-in activity. Session tokens and secrets are never displayed.</p>
      </div>
      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        <div><dt className="text-muted-foreground">Account email</dt><dd className="break-words font-medium">{overview.email}</dd></div>
        <div><dt className="text-muted-foreground">Account created</dt><dd>{format(overview.accountCreatedAt)}</dd></div>
        <div><dt className="text-muted-foreground">Last sign-in</dt><dd>{overview.lastLoginAt ? format(overview.lastLoginAt) : "Not available"}</dd></div>
        <div><dt className="text-muted-foreground">Previous sign-in</dt><dd>{overview.previousLoginAt ? format(overview.previousLoginAt) : "No earlier session recorded"}</dd></div>
        {overview.currentSession && <>
          <div><dt className="text-muted-foreground">Current session started</dt><dd>{format(overview.currentSession.createdAt)}</dd></div>
          <div><dt className="text-muted-foreground">Current session expires</dt><dd>{format(overview.currentSession.expiresAt)}</dd></div>
        </>}
        <div><dt className="text-muted-foreground">Active sessions</dt><dd>{overview.activeSessionCount}</dd></div>
        <div><dt className="text-muted-foreground">Auto logout after inactivity</dt><dd>{settings.autoLogoutMinutes} minutes</dd></div>
      </dl>
      <div className="border-t border-border pt-4"><SecuritySignOutButton /></div>
    </section>
    <AutoLogoutForm initial={settings.autoLogoutMinutes} />
    <ChangePasswordForm />
  </section>;
}
