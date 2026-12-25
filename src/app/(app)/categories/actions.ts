"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { categorySchema } from "@/lib/categories";
import { archiveCategory, CategoryError, createCategory, deleteCategory, updateCategory } from "@/server/categories";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

export type CategoryActionState = { error: string };

function parseForm(formData: FormData) {
  return categorySchema.safeParse({
    name: formData.get("name"),
    type: formData.get("type"),
    color: formData.get("color"),
    icon: formData.get("icon"),
  });
}

function refreshCategoryPages() {
  revalidatePath("/categories");
  revalidatePath("/categories/new");
  revalidatePath("/categories/[id]", "page");
  revalidatePath("/categories/[id]/edit", "page");
  revalidatePath("/transactions");
  revalidatePath("/transactions/new");
  revalidatePath("/transactions/[id]", "page");
  revalidatePath("/transactions/[id]/edit", "page");
  revalidatePath("/accounts/[id]", "page");
  revalidatePath("/budgets");
}

function failure(error: unknown): CategoryActionState {
  if (error instanceof CategoryError) return { error: error.message };
  console.error("Category operation failed.");
  return { error: "Unable to save the category. Please try again." };
}

export async function createCategoryAction(_state: CategoryActionState, formData: FormData): Promise<CategoryActionState> {
  const session = await requireSession();
  const requestId = z.uuid().safeParse(formData.get("requestId"));
  if (!requestId.success) return { error: "Invalid request. Reload the form and try again." };
  const result = parseForm(formData);
  if (!result.success) return { error: result.error.issues[0]?.message ?? "Invalid category." };
  let id: string;
  try {
    id = (await createCategory(prisma, session.user.id, result.data, requestId.data)).id;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { error: "This request was already submitted. Check the category list before retrying." };
    }
    return failure(error);
  }
  refreshCategoryPages();
  redirect(`/categories/${id}`);
}

export async function updateCategoryAction(id: string, _state: CategoryActionState, formData: FormData): Promise<CategoryActionState> {
  const session = await requireSession();
  if (!z.uuid().safeParse(id).success) return { error: "Category not found." };
  const result = parseForm(formData);
  if (!result.success) return { error: result.error.issues[0]?.message ?? "Invalid category." };
  try {
    await updateCategory(prisma, session.user.id, id, result.data);
  } catch (error) {
    return failure(error);
  }
  refreshCategoryPages();
  redirect(`/categories/${id}`);
}

export async function archiveCategoryAction(id: string): Promise<CategoryActionState> {
  const session = await requireSession();
  if (!z.uuid().safeParse(id).success) return { error: "Category not found." };
  try {
    await archiveCategory(prisma, session.user.id, id);
  } catch (error) {
    return failure(error);
  }

  refreshCategoryPages();
  redirect(`/categories/${id}`);
}

export async function deleteCategoryAction(id: string): Promise<CategoryActionState> {
  const session = await requireSession();
  if (!z.uuid().safeParse(id).success) return { error: "Category not found." };
  let result: "archived" | "deleted";
  try { result = await deleteCategory(prisma, session.user.id, id); }
  catch (error) { return failure(error); }
  refreshCategoryPages();
  redirect(result === "archived" ? `/categories/${id}` : "/categories");
}
