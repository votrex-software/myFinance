"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { budgetSchema } from "@/lib/budgets";
import { BudgetError, createBudget, deleteBudget, updateBudget } from "@/server/budgets";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

export type BudgetActionState = { error: string };

function parseForm(formData: FormData) {
  return budgetSchema.safeParse({
    categoryId: formData.get("categoryId"),
    amount: formData.get("amount"),
    currency: formData.get("currency"),
    startDate: formData.get("startDate"),
    endDate: formData.get("endDate"),
  });
}

function refreshBudgetPages() {
  revalidatePath("/budgets");
  revalidatePath("/budgets/new");
  revalidatePath("/budgets/[id]/edit", "page");
  revalidatePath("/categories");
  revalidatePath("/categories/[id]", "page");
  revalidatePath("/categories/[id]/edit", "page");
}

function failure(error: unknown): BudgetActionState {
  if (error instanceof BudgetError) return { error: error.message };
  console.error("Budget operation failed.");
  return { error: "Unable to save the budget. Please try again." };
}

export async function createBudgetAction(_state: BudgetActionState, formData: FormData): Promise<BudgetActionState> {
  const session = await requireSession();
  const requestId = z.uuid().safeParse(formData.get("requestId"));
  if (!requestId.success) return { error: "Invalid request. Reload the form and try again." };
  const result = parseForm(formData);
  if (!result.success) return { error: result.error.issues[0]?.message ?? "Invalid budget." };
  try {
    await createBudget(prisma, session.user.id, result.data, requestId.data);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { error: "This request was already submitted. Check the budget list before retrying." };
    }
    return failure(error);
  }
  refreshBudgetPages();
  redirect("/budgets");
}

export async function updateBudgetAction(id: string, _state: BudgetActionState, formData: FormData): Promise<BudgetActionState> {
  const session = await requireSession();
  if (!z.uuid().safeParse(id).success) return { error: "Budget not found." };
  const result = parseForm(formData);
  if (!result.success) return { error: result.error.issues[0]?.message ?? "Invalid budget." };
  try {
    await updateBudget(prisma, session.user.id, id, result.data);
  } catch (error) {
    return failure(error);
  }
  refreshBudgetPages();
  redirect("/budgets");
}

export async function deleteBudgetAction(id: string): Promise<{ error: string }> {
  const session = await requireSession();
  if (!z.uuid().safeParse(id).success) return { error: "Budget not found." };
  try {
    if (!await deleteBudget(prisma, session.user.id, id)) return { error: "Budget not found." };
  } catch {
    console.error("Budget deletion failed.");
    return { error: "Unable to delete the budget. Please try again." };
  }
  refreshBudgetPages();
  return { error: "" };
}
