import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { testDatabaseUrl } from "./support/test-database";

test("manages due dates and reminder history without external delivery", async ({ page, context }) => {
  const ownerId = process.env.E2E_OWNER_ID;
  const cookie = process.env.E2E_SESSION_COOKIE;
  if (!ownerId || !cookie) throw new Error("Missing isolated test owner or session.");
  await context.addCookies([{ name: "better-auth.session_token", value: cookie, url: "http://127.0.0.1:33181" }]);
  const pool = new Pool({ connectionString: testDatabaseUrl() });
  const contactId = randomUUID(), todayDebt = randomUUID(), overdueDebt = randomUUID(), noDateDebt = randomUUID();
  try {
    const [{ today }] = (await pool.query<{ today: string }>(`SELECT to_char((now() AT TIME ZONE 'Asia/Yangon')::date, 'YYYY-MM-DD') AS today`)).rows;
    await pool.query(`INSERT INTO "Contact" ("id", "userId", "name", "contactType", "updatedAt") VALUES ($1, $2, 'Reminder contact', 'PERSONAL', now())`, [contactId, ownerId]);
    await pool.query(`INSERT INTO "Debt" ("id", "userId", "contactId", "debtType", "title", "principalAmount", "startDate", "dueDate", "updatedAt")
      VALUES ($1, $4, $5, 'RECEIVABLE', 'Reminder due today', 100, '2000-01-01', $6::date, now()),
        ($2, $4, $5, 'PAYABLE', 'Reminder overdue debt', 100, '2000-01-01', $6::date - 1, now()),
        ($3, $4, $5, 'RECEIVABLE', 'Reminder no due date', 100, '2000-01-01', NULL, now())`,
    [todayDebt, overdueDebt, noDateDebt, ownerId, contactId, today]);

    await page.goto("/due-dates?filter=today");
    await expect(page.getByRole("link", { name: /Reminder due today/ })).toBeVisible();
    await page.goto("/due-dates?filter=overdue");
    await expect(page.getByRole("link", { name: /Reminder overdue debt/ })).toBeVisible();
    await page.goto("/due-dates?filter=none");
    await expect(page.getByRole("link", { name: /Reminder no due date/ })).toBeVisible();

    await page.goto(`/debts/${todayDebt}`);
    await page.getByRole("link", { name: "Add reminder" }).click();
    await page.getByLabel("Reminder type").selectOption("ON_DUE_DATE");
    await page.getByLabel("Reminder date").fill(today);
    await page.getByLabel("Message").fill("Call about payment");
    await page.getByRole("button", { name: "Save reminder" }).click();
    await expect(page.getByRole("heading", { name: "Reminder details" })).toBeVisible();
    const reminderUrl = page.url();

    await page.goto(`/reminders/new?debtId=${todayDebt}`);
    await page.getByLabel("Reminder type").selectOption("ON_DUE_DATE");
    await page.getByLabel("Reminder date").fill(today);
    await page.getByLabel("Message").fill("Duplicate");
    await page.getByRole("button", { name: "Save reminder" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "already exists" })).toBeVisible();

    await page.goto(reminderUrl);
    await page.getByRole("link", { name: "Edit reminder" }).click();
    await page.getByLabel("Message").fill("Call about repayment");
    await page.getByRole("button", { name: "Save reminder" }).click();
    await expect(page.getByText("Call about repayment")).toBeVisible();
    await page.getByRole("button", { name: "Mark completed" }).click();
    await expect(page.getByText("COMPLETED", { exact: true })).toBeVisible();
    await page.goto("/notifications");
    await expect(page.getByText("Email, SMS and push notifications are not sent.", { exact: false })).toBeVisible();
    await expect(page.getByRole("link", { name: /Call about repayment/ })).toBeVisible();

    await page.goto(`/reminders/new?debtId=${noDateDebt}`);
    await page.getByLabel("Message").fill("Custom reminder without due date");
    await page.getByRole("button", { name: "Save reminder" }).click();
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Delete reminder" }).click();
    await expect(page.getByText("CANCELLED", { exact: true })).toBeVisible();

    await page.goto(`/reminders/new?debtId=${todayDebt}`);
    await page.getByLabel("Message").fill("Pending until paid");
    await page.getByRole("button", { name: "Save reminder" }).click();
    await expect(page.getByRole("heading", { name: "Reminder details" })).toBeVisible();
    const pendingUrl = page.url();
    await page.goto(`/debts/${todayDebt}/payments/new`);
    await page.getByRole("textbox", { name: "Amount (MMK)" }).fill("100");
    await page.getByRole("button", { name: "Save payment" }).click();
    await expect(page.getByRole("heading", { name: "Payment details" })).toBeVisible();
    await page.goto(pendingUrl);
    await expect(page.getByText("CANCELLED", { exact: true })).toBeVisible();
    await expect(page.getByText("Debt paid", { exact: true })).toBeVisible();
    await page.goto("/reminders?view=history");
    await expect(page.getByRole("link", { name: /Call about repayment/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Pending until paid/ })).toBeVisible();
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/notifications");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  } finally {
    await pool.end();
  }
});

test("reminders and notification routes require authentication", async ({ browser }) => {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    for (const route of ["/reminders", "/reminders/new", "/notifications", "/due-dates"]) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login/);
    }
  } finally {
    await context.close();
  }
});
