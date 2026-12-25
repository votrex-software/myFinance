import type { LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { formatAccountAmount } from "@/lib/accounts";

type SummaryCardProps = {
  label: string;
  amount: string;
  note: string;
  icon: LucideIcon;
  currency: string;
  featured?: boolean;
};

export function SummaryCard({ label, amount, note, icon: Icon, currency, featured = false }: SummaryCardProps) {
  return (
    <Card className={featured
      ? "gap-0 rounded-2xl bg-emerald-800 py-0 text-white ring-0 dark:bg-emerald-900"
      : "gap-0 rounded-2xl py-0 shadow-[0_2px_12px_rgba(27,50,37,0.025)] ring-border"}>
      <CardContent className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <p className={featured ? "text-sm font-medium text-emerald-100" : "text-sm font-medium text-muted-foreground"}>{label}</p>
          <span className={featured
            ? "flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-emerald-50"
            : "flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400"}>
            <Icon aria-hidden="true" className="size-[19px]" strokeWidth={1.8} />
          </span>
        </div>
        <p className="mt-4 break-all text-xl font-semibold tracking-tight tabular-nums xl:text-[clamp(1.05rem,1.3vw,1.5rem)]">
          {formatAccountAmount(amount, currency)}
        </p>
        <p className={featured ? "mt-3 text-xs text-emerald-100/80" : "mt-3 text-xs text-muted-foreground"}>{note}</p>
      </CardContent>
    </Card>
  );
}
