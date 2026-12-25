import { Leaf, ShieldCheck } from "lucide-react";
import { LoginForm } from "@/components/auth/login-form";

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-5 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-9 flex items-center justify-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-emerald-800 text-white dark:bg-emerald-500 dark:text-emerald-950">
            <Leaf aria-hidden="true" className="size-5" />
          </span>
          <span className="text-xl font-semibold tracking-tight">MyFinance</span>
        </div>
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
          <p className="text-xs font-semibold tracking-[0.14em] text-emerald-700 uppercase dark:text-emerald-400">Private workspace</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">Welcome back</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Sign in to your MyFinance account.</p>
          <LoginForm />
        </div>
        <p className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <ShieldCheck aria-hidden="true" className="size-4" /> Account access is administrator-provisioned
        </p>
      </div>
    </main>
  );
}
