"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { reminderSchema } from "@/lib/reminders";
import { prisma } from "@/server/db";
import { createReminder, finishReminder, ReminderError, updateReminder } from "@/server/reminders";
import { requireSession } from "@/server/require-session";

export type ReminderActionState = { error: string };

function refresh() {
  for (const path of ["/", "/reminders", "/notifications", "/due-dates", "/debts"]) revalidatePath(path);
  for (const path of ["/reminders/[id]", "/reminders/[id]/edit", "/debts/[id]"]) revalidatePath(path, "page");
}

function failure(error: unknown): ReminderActionState {
  if (error instanceof ReminderError) return { error: error.message };
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { error: "A reminder for this debt, type, and date already exists." };
  console.error("Reminder operation failed.");
  return { error: "Unable to save the reminder. Please try again." };
}

export async function createReminderAction(_state: ReminderActionState, formData: FormData): Promise<ReminderActionState> {
  const session = await requireSession();
  const id = z.uuid().safeParse(formData.get("requestId"));
  const debtId = z.uuid().safeParse(formData.get("debtId"));
  const input = reminderSchema.safeParse(Object.fromEntries(formData));
  if (!id.success || !debtId.success) return { error: "Select a valid debt and reload the form." };
  if (!input.success) return { error: input.error.issues[0]?.message ?? "Invalid reminder." };
  try { await createReminder(prisma, session.user.id, debtId.data, input.data, id.data); } catch (error) { return failure(error); }
  refresh();
  redirect(`/reminders/${id.data}`);
}

export async function updateReminderAction(id: string, debtId: string, _state: ReminderActionState, formData: FormData): Promise<ReminderActionState> {
  const session = await requireSession();
  const version = z.iso.datetime().safeParse(formData.get("updatedAt"));
  const input = reminderSchema.safeParse(Object.fromEntries(formData));
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(debtId).success) return { error: "Reminder not found." };
  if (!version.success) return { error: "Invalid version. Reload and try again." };
  if (!input.success) return { error: input.error.issues[0]?.message ?? "Invalid reminder." };
  try { await updateReminder(prisma, session.user.id, debtId, id, version.data, input.data); } catch (error) { return failure(error); }
  refresh();
  redirect(`/reminders/${id}`);
}

export async function finishReminderAction(id: string, debtId: string, status: "COMPLETED" | "CANCELLED", _state: ReminderActionState, formData: FormData): Promise<ReminderActionState> {
  const session = await requireSession();
  const version = z.iso.datetime().safeParse(formData.get("updatedAt"));
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(debtId).success) return { error: "Reminder not found." };
  if (!z.enum(["COMPLETED", "CANCELLED"]).safeParse(status).success || !version.success) return { error: "Invalid request. Reload and try again." };
  try { await finishReminder(prisma, session.user.id, debtId, id, version.data, status); } catch (error) { return failure(error); }
  refresh();
  redirect(`/reminders/${id}`);
}
