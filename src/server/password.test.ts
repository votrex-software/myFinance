import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { emailSchema, hashPassword, passwordSchema, verifyPassword } from "./password";

describe("owner credentials", () => {
  it("validates and normalizes email, and enforces password length", () => {
    expect(emailSchema.parse(" Owner@Example.invalid ")).toBe("owner@example.invalid");
    expect(emailSchema.safeParse("not-an-email").success).toBe(false);
    expect(passwordSchema.safeParse("short").success).toBe(false);
    expect(passwordSchema.safeParse("x".repeat(129)).success).toBe(false);
    expect(passwordSchema.safeParse("a long passphrase").success).toBe(true);
  });

  it("hashes with Argon2id and rejects an incorrect password", async () => {
    const password = randomBytes(24).toString("base64url");
    const encoded = await hashPassword(password);
    expect(encoded).toMatch(/^\$argon2id\$/);
    expect(encoded).not.toContain(password);
    expect(await verifyPassword({ hash: encoded, password })).toBe(true);
    expect(await verifyPassword({ hash: encoded, password: `${password}wrong` })).toBe(false);
  });
});
