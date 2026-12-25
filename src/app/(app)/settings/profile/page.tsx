import { Suspense } from "react";
import { ProfileForm } from "@/components/settings/profile-form";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";
import { getSettings } from "@/server/settings";

export default function ProfileSettingsPage() {
  return <Suspense fallback={<p>Loading profile settings…</p>}><ProfileSettings /></Suspense>;
}

async function ProfileSettings() {
  const session = await requireSession();
  const settings = await getSettings(prisma, session.user.id);
  return <section>
    <h2 className="text-2xl font-semibold">Profile</h2>
    <p className="mt-2 text-sm text-muted-foreground">Your owner profile and account information. The email address is your protected sign-in identifier.</p>
    <ProfileForm settings={settings} />
  </section>;
}
