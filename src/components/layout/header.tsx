"use client";

import { useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { Menu, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { navigation } from "@/lib/navigation";
import { Sidebar } from "./sidebar";
import { LogoutButton } from "@/components/auth/logout-button";
import { updateHeaderThemeAction } from "@/app/(app)/settings/actions";

function subscribeToMount() {
  return () => {};
}

export function Header() {
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const mounted = useSyncExternalStore(subscribeToMount, () => true, () => false);
  const currentPage = navigation.find((item) => item.href === pathname || (item.href !== "/" && pathname.startsWith(`${item.href}/`)))?.label ?? "MyFinance";

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border bg-background/95 px-4 backdrop-blur-md sm:px-7 lg:px-10">
      <div className="flex items-center gap-3">
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger render={<Button variant="ghost" size="icon-lg" aria-label="Open navigation" className="lg:hidden" />}>
            <Menu aria-hidden="true" />
          </SheetTrigger>
          <SheetContent side="left" className="w-[280px] max-w-[85vw] gap-0 p-0">
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <SheetDescription className="sr-only">Navigate through MyFinance.</SheetDescription>
            <Sidebar onNavigate={() => setMenuOpen(false)} />
          </SheetContent>
        </Sheet>
        <div className="text-sm">
          <span className="hidden text-muted-foreground sm:inline">Workspace <span className="px-2 text-border">/</span></span>
          <span className="font-medium">{currentPage}</span>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <span className="hidden items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground sm:inline-flex">
          <span className="size-1.5 rounded-full bg-emerald-500" />
          Private workspace
        </span>
        <Button
          variant="ghost"
          size="icon-lg"
          aria-label="Dark mode"
          aria-pressed={mounted ? resolvedTheme === "dark" : undefined}
          disabled={!mounted}
          onClick={() => {
            const next = resolvedTheme === "dark" ? "light" : "dark";
            setTheme(next);
            void updateHeaderThemeAction(next === "dark" ? "DARK" : "LIGHT");
          }}
        >
          <Moon aria-hidden="true" className="size-[18px] dark:hidden" />
          <Sun aria-hidden="true" className="hidden size-[18px] dark:block" />
        </Button>
        <LogoutButton />
      </div>
    </header>
  );
}
