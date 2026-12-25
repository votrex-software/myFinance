import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { testDatabaseUrl } from "./support/test-database";

test("records an explicitly requested payment email as skipped when delivery is disabled", async ({ page, context }) => {
  const userId = process.env.E2E_OWNER_ID;
  const cookie = process.env.E2E_SESSION_COOKIE;
  if (!userId || !cookie) throw new Error("Missing isolated test owner or session.");
  await context.addCookies([{ name: "better-auth.session_token", value: cookie, url: "http://127.0.0.1:33181" }]);
  const contactId = randomUUID(), debtId = randomUUID();
  const pool = new Pool({ connectionString: testDatabaseUrl() });
  try {
    await pool.query(`INSERT INTO "Contact" ("id", "userId", "name", "email", "contactType", "updatedAt") VALUES ($1, $2, 'Email test contact', 'contact@example.invalid', 'PERSONAL', now())`, [contactId, userId]);
    await pool.query(`INSERT INTO "Debt" ("id", "userId", "contactId", "debtType", "title", "principalAmount", "currency", "startDate", "updatedAt") VALUES ($1, $2, $3, 'RECEIVABLE', 'Email test debt', 100, 'MMK', '2020-01-01', now())`, [debtId, userId, contactId]);
    await page.goto("/settings/notifications");
    await page.getByRole("checkbox", { name: "Enable payment email notifications" }).check();
    await page.getByRole("checkbox", { name: "Enable receivable payment emails" }).check();
    await page.getByRole("checkbox", { name: "Default to sending payment receipts" }).check();
    await page.getByRole("button", { name: "Save email settings" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Email preferences saved." })).toBeVisible();
    await page.goto(`/debts/${debtId}/payments/new`);
    await expect(page.getByRole("checkbox", { name: "Send payment confirmation email" })).toBeChecked();
    await page.getByRole("textbox", { name: "Amount (MMK)" }).fill("30");
    await page.getByRole("button", { name: "Save payment" }).click();
    await expect(page.getByRole("heading", { name: "Payment details" })).toBeVisible();
    await page.goto("/email-history");
    await expect(page.getByText("Recipient: contact@example.invalid · Status: SKIPPED")).toBeVisible();
    await expect(page.getByText("Email delivery is disabled.")).toBeVisible();
    await expect(page.getByRole("link", { name: "View payment" })).toBeVisible();
    await page.goto(`/debts/${debtId}/payments/new`);
    await page.getByRole("checkbox", { name: "Send payment confirmation email" }).uncheck();
    await page.getByRole("textbox", { name: "Amount (MMK)" }).fill("10");
    await page.getByRole("button", { name: "Save payment" }).click();
    await expect(page.getByRole("heading", { name: "Payment details" })).toBeVisible();
    const logs = await pool.query<{ count: string }>(`SELECT count(*) FROM "EmailLog" WHERE "userId" = $1 AND "debtId" = $2`, [userId, debtId]);
    expect(logs.rows[0].count).toBe("1");
  } finally {
    await pool.query(`UPDATE "UserSettings" SET "enablePaymentEmails" = false, "enableReceivableEmails" = false, "defaultSendPaymentReceipt" = false WHERE "userId" = $1`, [userId]);
    await pool.end();
  }
});

test("email history requires authentication", async ({ page }) => {
  await page.goto("/email-history");
  await expect(page).toHaveURL(/\/login/);
});
