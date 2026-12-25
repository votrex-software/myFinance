import { Suspense } from "react";
import { GeneralForm } from "@/components/settings/general-form";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";
import { getSettings } from "@/server/settings";

export default function GeneralSettingsPage() {
  return <Suspense fallback={<p>Loading general settings…</p>}><GeneralSettings /></Suspense>;
}

async function GeneralSettings() {
  const session = await requireSession();
  const settings = await getSettings(prisma, session.user.id);
  return <section>
    <h2 className="text-2xl font-semibold">General</h2>
    <p className="mt-2 text-sm text-muted-foreground">Currency, timezone, date format, language, and theme preferences for this owner account.</p>
    <GeneralForm settings={settings} />
  </section>;
}
