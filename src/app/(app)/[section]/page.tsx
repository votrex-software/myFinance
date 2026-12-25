import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { navigation } from "@/lib/navigation";
import { requireSession } from "@/server/require-session";

export function generateStaticParams() {
  return navigation.slice(1).filter(({ href }) => !["/accounts", "/transactions", "/categories", "/contacts", "/debts", "/budgets", "/reminders", "/notifications", "/reports"].includes(href)).map(({ href }) => ({ section: href.slice(1) }));
}

export default function PlaceholderPage({ params }: { params: Promise<{ section: string }> }) {
  return (
    <div className="py-10 sm:py-14">
      <p className="text-xs font-semibold tracking-[0.16em] text-emerald-700 uppercase dark:text-emerald-400">Workspace</p>
      <Suspense fallback={
        <div aria-label="Loading section" role="status">
          <div className="mt-2 h-9 w-40 rounded bg-muted" />
          <div className="mt-8 min-h-80 rounded-2xl border border-dashed border-border bg-card" />
        </div>
      }>
        <PlaceholderContent params={params} />
      </Suspense>
    </div>
  );
}

async function PlaceholderContent({ params }: { params: Promise<{ section: string }> }) {
  await requireSession();
  const { section } = await params;
  const item = navigation.find(({ href }) => href === `/${section}` && href !== "/");
  if (!item) notFound();
  const Icon = item.icon;

  return (
    <>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">{item.label}</h1>
      <section className="mt-8 flex min-h-80 flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card px-6 text-center">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
          <Icon aria-hidden="true" className="size-6" />
        </span>
        <h2 className="mt-5 text-lg font-semibold">{item.label} is coming later</h2>
        <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
          This is a placeholder. No financial data is connected in this preview.
        </p>
        <Link href="/" className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-emerald-700 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring dark:text-emerald-400">
          <ArrowLeft aria-hidden="true" className="size-4" /> Back to dashboard
        </Link>
      </section>
    </>
  );
}
