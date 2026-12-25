"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { paymentSchema } from "@/lib/payments";
import { prisma } from "@/server/db";
import { createPayment, PaymentError, updatePayment, voidPayment } from "@/server/payments";
import { requireSession } from "@/server/require-session";

export type PaymentActionState = { error: string };

function refresh() {
  for (const path of ["/", "/debts", "/contacts", "/reminders", "/due-dates", "/notifications", "/reports"]) revalidatePath(path);
  for (const path of ["/debts/[id]", "/debts/[id]/payments/new", "/debts/[id]/payments/[paymentId]", "/debts/[id]/payments/[paymentId]/edit", "/contacts/[id]", "/reminders/[id]", "/reminders/[id]/edit"]) revalidatePath(path, "page");
}

function failure(error: unknown): PaymentActionState {
  if (error instanceof PaymentError) return { error: error.message };
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { error: "This request was already submitted. Check payment history." };
  console.error("Payment operation failed.");
  return { error: "Unable to save the payment. Please try again." };
}

export async function createPaymentAction(debtId: string, _state: PaymentActionState, formData: FormData): Promise<PaymentActionState> {
  const session = await requireSession();
  const id = z.uuid().safeParse(formData.get("requestId"));
  const input = paymentSchema.safeParse(Object.fromEntries(formData));
  if (!z.uuid().safeParse(debtId).success || !id.success) return { error: "Invalid request. Reload and try again." };
  if (!input.success) return { error: input.error.issues[0]?.message ?? "Invalid payment." };
  try { await createPayment(prisma, session.user.id, debtId, input.data, id.data, formData.get("sendEmail") === "on"); } catch (error) { return failure(error); }
  refresh();
  redirect(`/debts/${debtId}/payments/${id.data}`);
}

export async function updatePaymentAction(debtId: string, id: string, _state: PaymentActionState, formData: FormData): Promise<PaymentActionState> {
  const session = await requireSession();
  const version = z.iso.datetime().safeParse(formData.get("updatedAt"));
  const input = paymentSchema.safeParse(Object.fromEntries(formData));
  if (!z.uuid().safeParse(debtId).success || !z.uuid().safeParse(id).success) return { error: "Payment not found." };
  if (!version.success) return { error: "Invalid version. Reload and try again." };
  if (!input.success) return { error: input.error.issues[0]?.message ?? "Invalid payment." };
  try { await updatePayment(prisma, session.user.id, debtId, id, version.data, input.data); } catch (error) { return failure(error); }
  refresh();
  redirect(`/debts/${debtId}/payments/${id}`);
}

export async function voidPaymentAction(debtId: string, id: string, _state: PaymentActionState, formData: FormData): Promise<PaymentActionState> {
  const session = await requireSession();
  const version = z.iso.datetime().safeParse(formData.get("updatedAt"));
  const reason = z.string().trim().max(500, "Reason must be at most 500 characters.").safeParse(formData.get("reason"));
  if (!z.uuid().safeParse(debtId).success || !z.uuid().safeParse(id).success) return { error: "Payment not found." };
  if (!version.success) return { error: "Invalid version. Reload and try again." };
  if (!reason.success) return { error: reason.error.issues[0]?.message ?? "Invalid reason." };
  try { await voidPayment(prisma, session.user.id, debtId, id, version.data, reason.data); } catch (error) { return failure(error); }
  refresh();
  redirect(`/debts/${debtId}/payments/${id}`);
}
