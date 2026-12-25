import { Suspense } from "react";
import { formatDateTimeValue } from "@/lib/settings";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";
import { getAboutInfo, getSettings } from "@/server/settings";

export default function AboutPage() {
  return <Suspense fallback={<p>Loading application information…</p>}><About /></Suspense>;
}

async function About() {
  const session = await requireSession();
  const [about, settings] = await Promise.all([getAboutInfo(prisma), getSettings(prisma, session.user.id)]);
  return <section className="space-y-6">
    <div>
      <h2 className="text-2xl font-semibold">About</h2>
      <p className="mt-2 text-sm text-muted-foreground">Application and deployment information. Secrets, connection strings, and internal infrastructure details are never shown here.</p>
    </div>
    <dl className="grid gap-5 rounded-2xl border border-border bg-card p-5 text-sm sm:grid-cols-2 sm:p-6">
      <div><dt className="text-muted-foreground">Application name</dt><dd className="mt-1 text-lg font-semibold">{about.name}</dd></div>
      <div><dt className="text-muted-foreground">Version</dt><dd className="mt-1 font-medium">{about.version}</dd></div>
      <div><dt className="text-muted-foreground">Environment</dt><dd className="mt-1 font-medium">{about.environment}</dd></div>
      <div><dt className="text-muted-foreground">Technology</dt><dd className="mt-1 font-medium">{about.stack}</dd></div>
      <div><dt className="text-muted-foreground">Database migration status</dt><dd className="mt-1 font-medium">{about.migrations ? `${about.migrations.applied} applied` : "Unavailable"}</dd>{about.migrations?.latestName && <p className="mt-1 break-all text-xs text-muted-foreground">Latest: {about.migrations.latestName}{about.migrations.latestAt ? ` · ${formatDateTimeValue(about.migrations.latestAt, settings.dateFormat, settings.timezone)}` : ""}</p>}</div>
      <div><dt className="text-muted-foreground">Copyright</dt><dd className="mt-1 font-medium">© {new Date().getFullYear()} MyFinance. Private personal finance ledger.</dd></div>
    </dl>
  </section>;
}
