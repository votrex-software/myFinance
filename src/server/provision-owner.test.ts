import { randomBytes, randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "../generated/prisma/client";
import { defaultCategories } from "../lib/categories";
import { testDatabaseUrl } from "../../tests/support/test-database";
import { verifyPassword } from "./password";
import { provisionOwner } from "./provision-owner";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }) });
let email: string;

beforeEach(async () => {
  if (await prisma.user.count() !== 0) throw new Error("The disposable test database must not contain a user.");
  email = `${randomUUID()}@example.invalid`;
});

afterEach(async () => {
  if (!email) return;
  const user = await prisma.user.findUnique({ where: { email } });
  if (user) {
    await prisma.category.deleteMany({ where: { userId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
  }
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("local owner provisioning", () => {
  it("creates one owner with a hash and refuses subsequent provisioning", async () => {
    const password = randomBytes(24).toString("base64url");
    await provisionOwner(prisma, email, password);
    const user = await prisma.user.findUniqueOrThrow({ where: { email }, include: { authAccounts: true } });
    expect(user.authAccounts).toHaveLength(1);
    const hash = user.authAccounts[0].password;
    expect(hash).not.toBe(password);
    expect(hash).toMatch(/^\$argon2id\$/);
    if (!hash) throw new Error("Password hash was not stored.");
    expect(await verifyPassword({ hash, password })).toBe(true);
    const categories = await prisma.category.findMany({ where: { userId: user.id } });
    expect(categories).toHaveLength(15);
    expect(categories.map(({ name, type, color, icon }) => ({ name, type, color, icon })))
      .toEqual(expect.arrayContaining(defaultCategories));
    const food = categories.find((category) => category.name === "Food" && category.type === "EXPENSE");
    if (!food) throw new Error("Missing default category.");
    await prisma.category.update({ where: { id: food.id }, data: { name: "Meals", archivedAt: new Date() } });
    await expect(provisionOwner(prisma, email, password)).rejects.toThrow("already been provisioned");
    await expect(provisionOwner(prisma, `other-${email}`, password)).rejects.toThrow("different email");
    expect(await prisma.user.count()).toBe(1);
    expect(await prisma.category.count({ where: { userId: user.id, name: "Food", type: "EXPENSE" } })).toBe(0);
    expect(await prisma.category.count({ where: { userId: user.id } })).toBe(15);
  });

  it("attaches credentials to an existing matching owner without changing profile data", async () => {
    const original = await prisma.user.create({ data: { email, currency: "USD", timezone: "Asia/Yangon" } });
    const existing = await prisma.category.create({ data: { userId: original.id, name: " food ", type: "EXPENSE", archivedAt: new Date() } });
    await provisionOwner(prisma, email, randomBytes(24).toString("base64url"));
    const owner = await prisma.user.findUniqueOrThrow({ where: { email }, include: { authAccounts: true } });
    expect(owner.id).toBe(original.id);
    expect(owner.currency).toBe("USD");
    expect(owner.authAccounts).toHaveLength(1);
    expect(owner.categoryDefaultsInitializedAt).not.toBeNull();
    expect(await prisma.category.count({ where: { userId: owner.id } })).toBe(15);
    expect((await prisma.category.findUniqueOrThrow({ where: { id: existing.id } })).archivedAt).not.toBeNull();
  });
});
