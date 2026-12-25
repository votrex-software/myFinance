"use client";

import { useActionState, useId, useState } from "react";
import Link from "next/link";
import { createCategoryAction, updateCategoryAction } from "@/app/(app)/categories/actions";
import { Button } from "@/components/ui/button";
import { categoryIconLabels, categoryIconSchema, type CategoryInput } from "@/lib/categories";
import { CategoryIcon } from "./category-icon";

const fieldClass = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:bg-muted";
type ExistingCategory = CategoryInput & { id: string; hasHistory: boolean };

export function CategoryForm({ category, requestId }: (
  { category: ExistingCategory; requestId?: never } | { category?: never; requestId: string }
)) {
  const formId = useId();
  const [state, action, pending] = useActionState(
    category ? updateCategoryAction.bind(null, category.id) : createCategoryAction,
    { error: "" },
  );
  const [name, setName] = useState(category?.name ?? "");
  const [type, setType] = useState<CategoryInput["type"]>(category?.type ?? "EXPENSE");
  const [color, setColor] = useState(category?.color ?? "#64748b");
  const [icon, setIcon] = useState<CategoryInput["icon"]>(category?.icon ?? "circle");
  return (
    <form action={action} className="mt-7 max-w-xl space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-7">
      {!category && <input type="hidden" name="requestId" value={requestId} />}
      <div className="space-y-2">
        <label htmlFor={`${formId}-name`} className="text-sm font-medium">Category name</label>
        <input id={`${formId}-name`} name="name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={100} className={fieldClass} />
      </div>
      <div className="space-y-2">
        <label htmlFor={`${formId}-type`} className="text-sm font-medium">Category type</label>
        {category?.hasHistory && <input type="hidden" name="type" value={type} />}
        <select id={`${formId}-type`} name="type" value={type} disabled={category?.hasHistory} onChange={(event) => {
          if (event.target.value === "INCOME" || event.target.value === "EXPENSE") setType(event.target.value);
        }} className={fieldClass} aria-describedby={`${formId}-type-help`}>
          <option value="EXPENSE">Expense</option><option value="INCOME">Income</option>
        </select>
        <p id={`${formId}-type-help`} className="text-xs text-muted-foreground">
          {category?.hasHistory ? "The type is locked because financial records reference this category." : "Choose income or expense."}
        </p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <label htmlFor={`${formId}-color`} className="text-sm font-medium">Color</label>
          <input id={`${formId}-color`} name="color" type="color" value={color} onChange={(event) => setColor(event.target.value)} className={`${fieldClass} cursor-pointer py-1`} />
        </div>
        <div className="space-y-2">
          <label htmlFor={`${formId}-icon`} className="text-sm font-medium">Icon</label>
          <select id={`${formId}-icon`} name="icon" value={icon} onChange={(event) => {
            const result = categoryIconSchema.safeParse(event.target.value);
            if (result.success) setIcon(result.data);
          }} className={fieldClass}>
            {Object.entries(categoryIconLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      </div>
      <div className="flex items-center gap-2 text-sm text-muted-foreground"><CategoryIcon name={icon} color={color} /> Icon preview</div>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <div className="flex items-center gap-4">
        <Button type="submit" disabled={pending} className="h-10 px-4">{pending ? "Saving…" : "Save category"}</Button>
        <Link href={category ? `/categories/${category.id}` : "/categories"} className="text-sm text-muted-foreground underline-offset-4 hover:underline">Cancel</Link>
      </div>
    </form>
  );
}
