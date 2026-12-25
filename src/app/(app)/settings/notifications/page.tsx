import { Suspense } from "react";
import Link from "next/link";
import { NotificationPreferencesForm } from "@/components/settings/notification-preferences-form";
import { EmailPreferencesForm } from "@/components/settings/email-preferences-form";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";
import { getSettings } from "@/server/settings";

export default function NotificationSettingsPage() {
  return <Suspense fallback={<p>Loading notification settings…</p>}><NotificationSettings /></Suspense>;
}

async function NotificationSettings() {
  const session = await requireSession();
  const settings = await getSettings(prisma, session.user.id);
  return <section>
    <h2 className="text-2xl font-semibold">Notifications</h2>
    <p className="mt-2 text-sm text-muted-foreground">Control in-app notifications and payment email preferences.</p>
    <NotificationPreferencesForm settings={settings} />
    <EmailPreferencesForm settings={settings} />
    <Link href="/email-history" className="mt-4 inline-block text-sm underline">View payment email history</Link>
  </section>;
}
