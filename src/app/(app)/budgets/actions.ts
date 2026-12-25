"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { deleteBudget } from "@/server/budgets";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

export async function deleteBudgetAction(id: string): Promise<{ error: string }> {
  const session = await requireSession();
  if (!z.uuid().safeParse(id).success) return { error: "Budget not found." };
  try {
    if (!await deleteBudget(prisma, session.user.id, id)) return { error: "Budget not found." };
  } catch {
    console.error("Budget deletion failed.");
    return { error: "Unable to delete the budget. Please try again." };
  }
  revalidatePath("/budgets");
  revalidatePath("/categories");
  revalidatePath("/categories/[id]", "page");
  return { error: "" };
}
