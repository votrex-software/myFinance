import { Suspense } from "react";
import { Header } from "./header";
import { Sidebar } from "./sidebar";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <a href="#main-content" className="sr-only fixed left-4 top-4 z-[100] rounded-lg bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only">
        Skip to content
      </a>
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 border-r border-border lg:block">
        <Suspense fallback={<div className="h-full bg-card" />}><Sidebar /></Suspense>
      </aside>
      <div className="min-w-0 lg:pl-64">
        <Suspense fallback={<div className="h-16 border-b border-border" />}><Header /></Suspense>
        <main id="main-content" className="mx-auto max-w-[1600px] px-4 pb-12 sm:px-7 lg:px-10">
          {children}
        </main>
      </div>
    </div>
  );
}
