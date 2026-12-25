"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Leaf, Sparkles } from "lucide-react";
import { navigation } from "@/lib/navigation";
import { cn } from "@/lib/utils";

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-white px-4 dark:bg-card">
      <Link href="/" onClick={onNavigate} className="flex items-center gap-3 px-2 py-7">
        <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-800 text-white dark:bg-emerald-500 dark:text-emerald-950">
          <Leaf aria-hidden="true" className="size-5" />
        </span>
        <span>
          <span className="block text-base font-semibold tracking-tight">MyFinance</span>
          <span className="block text-[11px] font-medium tracking-wide text-muted-foreground">YOUR MONEY, SIMPLIFIED</span>
        </span>
      </Link>

      <div className="px-3 pt-6 pb-3 text-[10px] font-semibold tracking-[0.16em] text-muted-foreground">
        WORKSPACE
      </div>
      <nav aria-label="Main navigation" className="space-y-1">
        {navigation.map(({ label, href, icon: Icon }) => {
          const active = pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
          return (
            <Link
              key={href}
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                active
                  ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon aria-hidden="true" className="size-[18px]" strokeWidth={1.8} />
              {label}
              {active && <span className="ml-auto size-1.5 rounded-full bg-emerald-600 dark:bg-emerald-300" />}
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto pb-5 pt-8">
        <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
          <Sparkles aria-hidden="true" className="mb-3 size-4 text-emerald-700 dark:text-emerald-400" />
          <p className="text-sm font-semibold">Dashboard preview</p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            Dashboard figures are sample data, not your finances.
          </p>
        </div>
      </div>
    </div>
  );
}
