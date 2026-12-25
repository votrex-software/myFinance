"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { accountSchema } from "@/lib/accounts";
import { AccountError, archiveAccount, createAccount, deleteAccount, updateAccount } from "@/server/accounts";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

export type AccountActionState = { error: string };

function accountInput(formData: FormData) {
  return accountSchema.safeParse(Object.fromEntries(formData));
}

export async function createAccountAction(_state: AccountActionState, formData: FormData): Promise<AccountActionState> {
  const session = await requireSession();
  const result = accountInput(formData);
  if (!result.success) return { error: result.error.issues[0]?.message ?? "Invalid account details." };
  let id: string;
  try {
    const account = await createAccount(prisma, session.user.id, result.data);
    id = account.id;
  } catch {
    console.error("Account creation failed.");
    return { error: "Unable to create the account. Please try again." };
  }
  revalidatePath("/accounts");
  revalidatePath("/accounts/[id]", "page");
  redirect(`/accounts/${id}`);
}

export async function updateAccountAction(id: string, _state: AccountActionState, formData: FormData): Promise<AccountActionState> {
  const session = await requireSession();
  if (!z.uuid().safeParse(id).success) return { error: "Account not found." };
  const result = accountInput(formData);
  if (!result.success) return { error: result.error.issues[0]?.message ?? "Invalid account details." };
  try {
    await updateAccount(prisma, session.user.id, id, result.data);
  } catch (error) {
    if (error instanceof AccountError) return { error: error.message };
    console.error("Account update failed.");
    return { error: "Unable to update the account. Please try again." };
  }
  revalidatePath("/accounts");
  revalidatePath("/accounts/[id]", "page");
  redirect(`/accounts/${id}`);
}

export async function archiveAccountAction(id: string): Promise<AccountActionState> {
  const session = await requireSession();
  if (!z.uuid().safeParse(id).success) return { error: "Account not found." };
  try {
    await archiveAccount(prisma, session.user.id, id);
  } catch (error) {
    if (error instanceof AccountError) return { error: error.message };
    console.error("Account archive failed.");
    return { error: "Unable to archive the account. Please try again." };
  }

  revalidatePath("/accounts");
  revalidatePath("/accounts/[id]", "page");
  redirect(`/accounts/${id}`);
}

export async function deleteAccountAction(id: string): Promise<AccountActionState> {
  const session = await requireSession();
  if (!z.uuid().safeParse(id).success) return { error: "Account not found." };
  let result: "archived" | "deleted";
  try { result = await deleteAccount(prisma, session.user.id, id); }
  catch (error) {
    if (error instanceof AccountError) return { error: error.message };
    console.error("Account deletion failed.");
    return { error: "Unable to delete or archive the account. Please try again." };
  }
  for (const path of ["/accounts", "/transactions", "/transactions/new"]) revalidatePath(path);
  revalidatePath("/accounts/[id]", "page");
  redirect(result === "archived" ? `/accounts/${id}` : "/accounts");
}
