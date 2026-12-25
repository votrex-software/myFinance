import type { PrismaClient } from "../generated/prisma/client";
import { contactSchema, type ContactInput } from "../lib/contacts";

export class ContactError extends Error {}

function validated(input: ContactInput) {
  const result = contactSchema.safeParse(input);
  if (!result.success) throw new ContactError(result.error.issues[0]?.message ?? "Invalid contact.");
  return {
    ...result.data,
    phoneNumber: result.data.phoneNumber || null,
    email: result.data.email || null,
    address: result.data.address || null,
    notes: result.data.notes || null,
  };
}

export async function listContacts(prisma: PrismaClient, userId: string, search = "", type?: "PERSONAL" | "BUSINESS") {
  return prisma.contact.findMany({
    where: { userId, name: { contains: search, mode: "insensitive" }, ...(type ? { contactType: type } : {}) },
    orderBy: [{ archivedAt: "asc" }, { name: "asc" }, { id: "asc" }],
  });
}

export async function getContact(prisma: PrismaClient, userId: string, id: string) {
  return prisma.contact.findFirst({ where: { id, userId } });
}

export async function createContact(prisma: PrismaClient, userId: string, input: ContactInput, id?: string) {
  return prisma.contact.create({ data: { ...validated(input), userId, ...(id ? { id } : {}) } });
}

export async function updateContact(prisma: PrismaClient, userId: string, id: string, input: ContactInput) {
  const result = await prisma.contact.updateMany({ where: { id, userId }, data: validated(input) });
  if (!result.count) throw new ContactError("Contact not found.");
}

export async function archiveContact(prisma: PrismaClient, userId: string, id: string) {
  const result = await prisma.contact.updateMany({ where: { id, userId, archivedAt: null }, data: { archivedAt: new Date() } });
  if (!result.count) throw new ContactError("Contact not found or already archived.");
}

export async function deleteContact(prisma: PrismaClient, userId: string, id: string) {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ archivedAt: Date | null }[]>`
      SELECT "archivedAt" FROM "Contact" WHERE "id" = ${id}::uuid AND "userId" = ${userId}::uuid FOR UPDATE
    `;
    if (!locked.length) throw new ContactError("Contact not found.");
    if (await tx.debt.count({ where: { contactId: id, userId } })) {
      if (locked[0].archivedAt) throw new ContactError("This contact has debt history and is already archived.");
      await tx.contact.update({ where: { id }, data: { archivedAt: new Date() } });
      return "archived" as const;
    }
    await tx.contact.delete({ where: { id } });
    return "deleted" as const;
  });
}

