"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, CircleUser, Database, HandCoins, Info, ReceiptText, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

export const settingsSections = [
  { href: "/settings/profile", label: "Profile", icon: CircleUser },
  { href: "/settings/general", label: "General", icon: SlidersHorizontal },
  { href: "/settings/debt-preferences", label: "Debt Preferences", icon: HandCoins },
  { href: "/settings/notifications", label: "Notifications", icon: Bell },
  { href: "/settings/payment-receipt", label: "Payment & Receipt", icon: ReceiptText },
  { href: "/settings/security", label: "Security", icon: ShieldCheck },
  { href: "/settings/backup-data", label: "Backup & Data", icon: Database },
  { href: "/settings/about", label: "About", icon: Info },
] as const;

export function SettingsNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Settings sections" className="lg:w-60 lg:shrink-0">
      <ul className="flex gap-2 overflow-x-auto pb-2 lg:sticky lg:top-24 lg:flex-col lg:overflow-visible lg:pb-0">
        {settingsSections.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return <li key={href} className="shrink-0">
            <Link
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-10 items-center gap-2.5 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                active
                  ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon aria-hidden="true" className="size-4" strokeWidth={1.8} />
              {label}
            </Link>
          </li>;
        })}
      </ul>
    </nav>
  );
}
