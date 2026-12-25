import { Suspense } from "react";
import { DebtPreferencesForm } from "@/components/settings/debt-preferences-form";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";
import { getSettings } from "@/server/settings";

export default function DebtPreferencesPage() {
  return <Suspense fallback={<p>Loading debt preferences…</p>}><DebtPreferences /></Suspense>;
}

async function DebtPreferences() {
  const session = await requireSession();
  const settings = await getSettings(prisma, session.user.id);
  return <section>
    <h2 className="text-2xl font-semibold">Debt Preferences</h2>
    <p className="mt-2 text-sm text-muted-foreground">Defaults for newly created debts. Existing debt records retain their own configuration.</p>
    <DebtPreferencesForm settings={settings} />
  </section>;
}
