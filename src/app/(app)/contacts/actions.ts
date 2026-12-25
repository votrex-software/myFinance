"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { contactSchema } from "@/lib/contacts";
import { archiveContact, ContactError, createContact, deleteContact, updateContact } from "@/server/contacts";
import { prisma } from "@/server/db";
import { requireSession } from "@/server/require-session";

export type ContactActionState = { error: string };

function refresh() {
  for (const path of ["/", "/contacts", "/debts", "/debts/new", "/reminders", "/notifications", "/due-dates", "/reports"]) revalidatePath(path);
  for (const path of ["/contacts/[id]", "/contacts/[id]/edit", "/debts/[id]"]) revalidatePath(path, "page");
}

function failure(error: unknown): ContactActionState {
  if (error instanceof ContactError) return { error: error.message };
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { error: "This request was already submitted. Check the contact list." };
  console.error("Contact operation failed.");
  return { error: "Unable to save the contact. Please try again." };
}

export async function createContactAction(_state: ContactActionState, formData: FormData): Promise<ContactActionState> {
  const session = await requireSession();
  const id = z.uuid().safeParse(formData.get("requestId"));
  const input = contactSchema.safeParse(Object.fromEntries(formData));
  if (!id.success) return { error: "Invalid request. Reload and try again." };
  if (!input.success) return { error: input.error.issues[0]?.message ?? "Invalid contact." };
  try { await createContact(prisma, session.user.id, input.data, id.data); } catch (error) { return failure(error); }
  refresh();
  redirect(`/contacts/${id.data}`);
}

export async function updateContactAction(id: string, _state: ContactActionState, formData: FormData): Promise<ContactActionState> {
  const session = await requireSession();
  const input = contactSchema.safeParse(Object.fromEntries(formData));
  if (!z.uuid().safeParse(id).success) return { error: "Contact not found." };
  if (!input.success) return { error: input.error.issues[0]?.message ?? "Invalid contact." };
  try { await updateContact(prisma, session.user.id, id, input.data); } catch (error) { return failure(error); }
  refresh();
  redirect(`/contacts/${id}`);
}

export async function archiveContactAction(id: string): Promise<ContactActionState> {
  const session = await requireSession();
  if (!z.uuid().safeParse(id).success) return { error: "Contact not found." };
  try { await archiveContact(prisma, session.user.id, id); } catch (error) { return failure(error); }
  refresh();
  redirect(`/contacts/${id}`);
}

export async function deleteContactAction(id: string): Promise<ContactActionState> {
  const session = await requireSession();
  if (!z.uuid().safeParse(id).success) return { error: "Contact not found." };
  let result: "archived" | "deleted";
  try { result = await deleteContact(prisma, session.user.id, id); } catch (error) { return failure(error); }
  refresh();
  redirect(result === "archived" ? `/contacts/${id}` : "/contacts");
}
