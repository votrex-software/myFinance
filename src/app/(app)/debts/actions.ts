"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { debtCreateSchema, debtEditSchema } from "@/lib/debts";
import { archiveDebt, createDebt, DebtError, deleteDebt, updateDebt } from "@/server/debts";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

export type DebtActionState = { error: string };

function refresh() {
  for (const path of ["/", "/debts", "/contacts", "/reminders", "/due-dates", "/notifications", "/reports"]) revalidatePath(path);
  for (const path of ["/debts/[id]", "/debts/[id]/edit", "/debts/[id]/payments/new", "/debts/[id]/payments/[paymentId]", "/contacts/[id]", "/reminders/[id]", "/reminders/[id]/edit"]) revalidatePath(path, "page");
}

function failure(error: unknown): DebtActionState {
  if (error instanceof DebtError) return { error: error.message };
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { error: "This request was already submitted. Check the debt list." };
  console.error("Debt operation failed.");
  return { error: "Unable to save the debt. Please try again." };
}

export async function createDebtAction(_state: DebtActionState, formData: FormData): Promise<DebtActionState> {
  const session = await requireSession();
  const id = z.uuid().safeParse(formData.get("requestId"));
  const input = debtCreateSchema.safeParse(Object.fromEntries(formData));
  if (!id.success) return { error: "Invalid request. Reload and try again." };
  if (!input.success) return { error: input.error.issues[0]?.message ?? "Invalid debt." };
  try { await createDebt(prisma, session.user.id, input.data, id.data); } catch (error) { return failure(error); }
  refresh();
  redirect(`/debts/${id.data}`);
}

export async function updateDebtAction(id: string, _state: DebtActionState, formData: FormData): Promise<DebtActionState> {
  const session = await requireSession();
  const version = z.iso.datetime().safeParse(formData.get("updatedAt"));
  const input = debtEditSchema.safeParse(Object.fromEntries(formData));
  if (!z.uuid().safeParse(id).success) return { error: "Debt not found." };
  if (!version.success) return { error: "Invalid version. Reload and try again." };
  if (!input.success) return { error: input.error.issues[0]?.message ?? "Invalid debt." };
  try { await updateDebt(prisma, session.user.id, id, version.data, input.data); } catch (error) { return failure(error); }
  refresh();
  redirect(`/debts/${id}`);
}

export async function archiveDebtAction(id: string): Promise<DebtActionState> {
  const session = await requireSession();
  if (!z.uuid().safeParse(id).success) return { error: "Debt not found." };
  try { await archiveDebt(prisma, session.user.id, id); } catch (error) { return failure(error); }
  refresh();
  redirect(`/debts/${id}`);
}

export async function deleteDebtAction(id: string): Promise<DebtActionState> {
  const session = await requireSession();
  if (!z.uuid().safeParse(id).success) return { error: "Debt not found." };
  let result: "archived" | "deleted";
  try { result = await deleteDebt(prisma, session.user.id, id); } catch (error) { return failure(error); }
  refresh();
  redirect(result === "archived" ? `/debts/${id}` : "/debts");
}
