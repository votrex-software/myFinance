import { Prisma, type PrismaClient } from "../generated/prisma/client";
import { defaultCategories } from "../lib/categories";
import { emailSchema, hashPassword, passwordSchema } from "./password";

export class ProvisionError extends Error {}

export async function provisionOwner(prisma: PrismaClient, email: string, password: string) {
  const parsedEmail = emailSchema.safeParse(email);
  if (!parsedEmail.success) throw new ProvisionError("Enter a valid email address.");
  if (!passwordSchema.safeParse(password).success) {
    throw new ProvisionError("Password must contain 15 to 128 characters.");
  }

  const passwordHash = await hashPassword(password);
  try {
    await prisma.$transaction(async (tx) => {
      const owner = await tx.user.findFirst();
      if (owner && owner.email.toLowerCase() !== parsedEmail.data) {
        throw new ProvisionError("An owner already exists with a different email address.");
      }

      const user = owner ?? await tx.user.create({ data: { email: parsedEmail.data } });
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id}::uuid FOR UPDATE`;
      if (await tx.authAccount.findFirst({ where: { userId: user.id } })) {
        throw new ProvisionError("Credentials have already been provisioned; no changes were made.");
      }
      const current = await tx.user.findUniqueOrThrow({ where: { id: user.id } });
      if (!current.categoryDefaultsInitializedAt) {
        const existing = await tx.category.findMany({ where: { userId: user.id }, select: { name: true, type: true } });
        const missing = defaultCategories.filter((candidate) => !existing.some((category) =>
          category.type === candidate.type && category.name.trim().toLowerCase() === candidate.name.toLowerCase(),
        ));
        await tx.category.createMany({ data: missing.map((category) => ({ ...category, userId: user.id })) });
        await tx.user.update({ where: { id: user.id }, data: { categoryDefaultsInitializedAt: new Date() } });
      }
      await tx.authAccount.create({
        data: {
          userId: user.id,
          accountId: user.id,
          providerId: "credential",
          password: passwordHash,
        },
      });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ProvisionError("An owner or credentials already exist; no changes were made.");
    }
    throw error;
  }
}
