import { Suspense } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { CategoryForm } from "@/components/categories/category-form";
import { listCategories } from "@/server/categories";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

export default function EditCategoryPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<p className="py-10 text-sm text-muted-foreground">Loading category…</p>}><EditCategory params={params} /></Suspense>;
}

async function EditCategory({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [category] = await listCategories(prisma, session.user.id, id);
  if (!category) notFound();
  return (
    <div className="py-8 sm:py-10">
      <h1 className="text-3xl font-semibold tracking-tight">Edit category</h1>
      <p className="mt-2 text-sm text-muted-foreground">Update category details.</p>
      <CategoryForm key={JSON.stringify([category.id, category.name, category.type, category.color, category.icon, category.hasHistory])} category={{
        id: category.id, name: category.name, type: category.type, color: category.color,
        icon: category.icon, hasHistory: category.hasHistory,
      }} />
    </div>
  );
}
