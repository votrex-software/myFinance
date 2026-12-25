import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const script = path.join(process.cwd(), "docker/validate-production-env.mjs");
const valid = {
  NODE_ENV: "production" as const,
  DATABASE_URL: "postgresql://myfinance:database-password@db:5432/myfinance?schema=public",
  BETTER_AUTH_SECRET: "separate-authentication-secret-123456789",
  BETTER_AUTH_URL: "https://myfinance.example.invalid",
  TZ: "Asia/Yangon",
};

function check(overrides: Record<string, string>) {
  return spawnSync(process.execPath, [script], { env: { ...process.env, ...valid, ...overrides }, encoding: "utf8" });
}

describe("production startup configuration", () => {
  it("accepts valid configuration", () => {
    const result = check({});
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
  });

  it("rejects missing or malformed database credentials without exposing them", () => {
    for (const database of ["", "http://example.invalid/db", "postgresql://user@db/myfinance", "postgresql://user:p%ZZ@db/db", "postgresql://u:replace_with_a_random_password@db/db"]) {
      const result = check({ DATABASE_URL: database });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("DATABASE_URL");
      expect(result.stderr).not.toContain(database || valid.BETTER_AUTH_SECRET);
    }
  });

  it("requires a separate secret, HTTPS origin, and the ledger timezone", () => {
    expect(check({ BETTER_AUTH_SECRET: "short" }).status).toBe(1);
    expect(check({ BETTER_AUTH_SECRET: valid.BETTER_AUTH_SECRET, DATABASE_URL: `postgresql://u:${valid.BETTER_AUTH_SECRET}@db/db` }).status).toBe(1);
    for (const origin of ["http://localhost:3000", "https://finance.example.com", "https://example.invalid/path", "not-a-url"]) {
      expect(check({ BETTER_AUTH_URL: origin }).status).toBe(1);
    }
    expect(check({ TZ: "UTC" }).status).toBe(1);
    expect(check({ NODE_ENV: "development" }).status).toBe(1);
  });

  it("requires email sender and webhook configuration when email is enabled", () => {
    expect(check({ EMAIL_ENABLED: "yes" }).status).toBe(1);
    expect(check({ EMAIL_ENABLED: "true", EMAIL_FROM: "", RESEND_WEBHOOK_SECRET: "" }).status).toBe(1);
    expect(check({ EMAIL_ENABLED: "true", EMAIL_FROM: "receipts@example.invalid", RESEND_WEBHOOK_SECRET: "test-secret" }).status).toBe(0);
  });
});
