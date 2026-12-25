import { randomBytes, randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "../generated/prisma/client";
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
  if (user) await prisma.user.delete({ where: { id: user.id } });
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
    await expect(provisionOwner(prisma, email, password)).rejects.toThrow("already been provisioned");
    await expect(provisionOwner(prisma, `other-${email}`, password)).rejects.toThrow("different email");
    expect(await prisma.user.count()).toBe(1);
  });

  it("attaches credentials to an existing matching owner without changing profile data", async () => {
    const original = await prisma.user.create({ data: { email, currency: "USD", timezone: "Asia/Yangon" } });
    await provisionOwner(prisma, email, randomBytes(24).toString("base64url"));
    const owner = await prisma.user.findUniqueOrThrow({ where: { email }, include: { authAccounts: true } });
    expect(owner.id).toBe(original.id);
    expect(owner.currency).toBe("USD");
    expect(owner.authAccounts).toHaveLength(1);
  });
});
