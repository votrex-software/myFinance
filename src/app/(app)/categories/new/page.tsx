import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import { CategoryForm } from "@/components/categories/category-form";
import { requireSession } from "@/server/require-session";

export default function NewCategoryPage() {
  return <Suspense fallback={<p className="py-10 text-sm text-muted-foreground">Loading…</p>}><NewCategory /></Suspense>;
}

async function NewCategory() {
  await requireSession();
  return (
    <div className="py-8 sm:py-10">
      <h1 className="text-3xl font-semibold tracking-tight">Add category</h1>
      <p className="mt-2 text-sm text-muted-foreground">Choose a name, type, color, and icon.</p>
      <CategoryForm requestId={randomUUID()} />
    </div>
  );
}
