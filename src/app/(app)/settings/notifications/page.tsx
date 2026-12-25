import { Suspense } from "react";
import { NotificationPreferencesForm } from "@/components/settings/notification-preferences-form";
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
    <p className="mt-2 text-sm text-muted-foreground">Control in-app notifications and due-date reminder schedule. External channels are not configured.</p>
    <NotificationPreferencesForm settings={settings} />
  </section>;
}
