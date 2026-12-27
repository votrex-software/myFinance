"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { transactionSchema } from "@/lib/transactions";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";
import { createTransaction, TransactionError, updateTransaction, voidTransaction } from "@/server/transactions";

export type TransactionActionState = { error: string };

function parseForm(formData: FormData) {
  return transactionSchema.safeParse({
    type: formData.get("type"),
    accountId: formData.get("accountId"),
    destinationAccountId: formData.get("destinationAccountId") ?? "",
    categoryId: formData.get("categoryId") ?? "",
    amount: formData.get("amount"),
    exchangeRate: formData.get("exchangeRate") ?? "",
    date: formData.get("date"),
    description: formData.get("description") ?? "",
    notes: formData.get("notes") ?? "",
  });
}

function refreshFinancialPages() {
  revalidatePath("/transactions");
  revalidatePath("/transactions/new");
  revalidatePath("/transactions/[id]", "page");
  revalidatePath("/accounts");
  revalidatePath("/accounts/[id]", "page");
  revalidatePath("/categories");
  revalidatePath("/categories/[id]", "page");
  revalidatePath("/categories/[id]/edit", "page");
  revalidatePath("/budgets");
}

function failure(error: unknown): TransactionActionState {
  if (error instanceof TransactionError) return { error: error.message };
  console.error("Transaction operation failed.");
  return { error: "Unable to save the transaction. Please try again." };
}

export async function createTransactionAction(_state: TransactionActionState, formData: FormData): Promise<TransactionActionState> {
  const session = await requireSession();
  const requestId = z.uuid().safeParse(formData.get("requestId"));
  if (!requestId.success) return { error: "Invalid request. Reload the form and try again." };
  const result = parseForm(formData);
  if (!result.success) return { error: result.error.issues[0]?.message ?? "Invalid transaction." };
  let id: string;
  try {
    id = (await createTransaction(prisma, session.user.id, result.data, requestId.data)).id;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { error: "This request was already submitted. Check the transaction list before retrying." };
    }
    return failure(error);
  }
  refreshFinancialPages();
  redirect(`/transactions/${id}`);
}

export async function updateTransactionAction(id: string, _state: TransactionActionState, formData: FormData): Promise<TransactionActionState> {
  const session = await requireSession();
  if (!z.uuid().safeParse(id).success) return { error: "Transaction not found." };
  const version = z.iso.datetime().safeParse(formData.get("updatedAt"));
  if (!version.success) return { error: "Invalid transaction version. Reload and try again." };
  const result = parseForm(formData);
  if (!result.success) return { error: result.error.issues[0]?.message ?? "Invalid transaction." };
  try {
    await updateTransaction(prisma, session.user.id, id, version.data, result.data);
  } catch (error) {
    return failure(error);
  }
  refreshFinancialPages();
  redirect(`/transactions/${id}`);
}

export async function voidTransactionAction(id: string, _state: TransactionActionState, formData: FormData): Promise<TransactionActionState> {
  const session = await requireSession();
  if (!z.uuid().safeParse(id).success) return { error: "Transaction not found." };
  const version = z.iso.datetime().safeParse(formData.get("updatedAt"));
  const reason = z.string().trim().max(500, "Reason must be at most 500 characters.").safeParse(formData.get("reason"));
  if (!version.success) return { error: "Invalid transaction version. Reload and try again." };
  if (!reason.success) return { error: reason.error.issues[0]?.message ?? "Invalid reason." };
  try {
    await voidTransaction(prisma, session.user.id, id, version.data, reason.data);
  } catch (error) {
    return failure(error);
  }
  refreshFinancialPages();
  redirect(`/transactions/${id}`);
}
