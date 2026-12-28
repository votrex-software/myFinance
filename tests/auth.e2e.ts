import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { testDatabaseUrl } from "./support/test-database";

test("health endpoint checks the database without exposing protected data", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
  expect(response.headers()["cache-control"]).toContain("no-store");
});

const origin = "http://127.0.0.1:33181";
const pool = new Pool({ connectionString: testDatabaseUrl() });

test.afterAll(async () => {
  await pool.end();
});

function credentials() {
  const email = process.env.E2E_EMAIL;
  const password = process.env.E2E_PASSWORD;
  if (!email || !password) throw new Error("Missing isolated test credentials.");
  return { email, password };
}

test("protected pages and APIs reject anonymous access", async ({ page, request }) => {
  const response = await request.get("/", { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(response.headers().location).toContain("/login");
  expect((await request.get("/api/private", { maxRedirects: 0 })).status()).toBe(401);
  expect((await request.post("/", { maxRedirects: 0, headers: { "Next-Action": "invalid" } })).status()).toBe(307);
  await page.goto("/transactions");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await page.goto("/budgets");
  await expect(page).toHaveURL(/\/login$/);
});

test("public signup is disabled before and after provisioning", async ({ request }) => {
  const { email, password } = credentials();
  expect(Number(process.env.E2E_EMPTY_SIGNUP_STATUS)).toBeGreaterThanOrEqual(400);
  const response = await request.post("/api/auth/sign-up/email", {
    headers: { origin },
    data: { name: "Example", email: `other-${email}`, password },
  });
  expect(response.ok()).toBe(false);
  const result = await pool.query<{ count: string }>(`SELECT count(*) FROM "User"`);
  expect(result.rows[0].count).toBe("1");
});

test("login rejects oversized passwords and untrusted origins", async ({ request }) => {
  const { email } = credentials();
  const oversized = await request.post("/api/auth/sign-in/email", {
    headers: { origin },
    data: { email, password: "x".repeat(129) },
  });
  expect(oversized.status()).toBe(400);
  const crossOrigin = await request.post("/api/auth/sign-in/email", {
    headers: { origin: "https://untrusted.example.invalid" },
    data: { email, password: randomBytes(24).toString("base64url") },
  });
  expect(crossOrigin.status()).toBe(403);
});

test("login rejects wrong credentials, and logout revokes the database session", async ({ page, context }) => {
  const { email, password } = credentials();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(`${password}wrong`);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("form").getByRole("alert")).toContainText("Unable to sign in");

  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Debt dashboard" })).toBeVisible();
  const cookie = (await context.cookies()).find((item) => item.name === "better-auth.session_token");
  expect(cookie).toBeDefined();
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.sameSite).toBe("Lax");
  const sessions = await pool.query<{ expiresAt: Date; createdAt: Date }>(
    `SELECT "expiresAt", "createdAt" FROM "AuthSession" WHERE "userId" = $1`,
    [process.env.E2E_OWNER_ID],
  );
  expect(sessions.rows.length).toBeGreaterThanOrEqual(1);
  for (const session of sessions.rows) {
    // Database timestamps are truncated to milliseconds, so allow a 1ms rounding difference.
    expect(Math.abs(session.expiresAt.getTime() - session.createdAt.getTime() - 12 * 60 * 60 * 1000)).toBeLessThanOrEqual(2);
  }

  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Transactions" }).click();
  await expect(page.getByRole("heading", { name: "Transactions", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/login$/);
  if (!cookie) throw new Error("Expected a session cookie.");
  await context.addCookies([cookie]);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});

test("login attempts share an atomic limit despite spoofed forwarding headers", async ({ request }) => {
  const { email } = credentials();
  const key = "127.0.0.1|/sign-in/email";
  await pool.query(`DELETE FROM "AuthRateLimit" WHERE "key" = $1`, [key]);
  try {
    const attempts = await Promise.all(Array.from({ length: 6 }, (_, index) =>
      request.post("/api/auth/sign-in/email", {
        headers: { origin, "x-forwarded-for": `192.0.2.${index + 1}` },
        data: { email, password: randomBytes(24).toString("base64url") },
      }),
    ));
    expect(attempts.filter((response) => response.status() === 429)).toHaveLength(1);
    expect(attempts.filter((response) => response.status() !== 429)).toHaveLength(5);
  } finally {
    await pool.query(`DELETE FROM "AuthRateLimit" WHERE "key" = $1`, [key]);
  }
});
