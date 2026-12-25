"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/server/db";
import { EmailRetryError, retryPaymentEmail } from "@/server/email-history";
import { requireSession } from "@/server/require-session";

export async function retryEmailAction(_state: { error: string; success?: string }, formData: FormData) {
  const session = await requireSession();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "Notification not found." };
  try { await retryPaymentEmail(prisma, session.user.id, id.data); } catch (error) {
    if (error instanceof EmailRetryError) return { error: error.message };
    console.error("Email retry request failed.");
    return { error: "Unable to retry the notification." };
  }
  revalidatePath("/email-history");
  return { error: "", success: "Notification queued for retry." };
}
