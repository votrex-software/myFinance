import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { testDatabaseUrl } from "./support/test-database";

test.beforeEach(async ({ context }) => {
  const value = process.env.E2E_SESSION_COOKIE;
  if (!value) throw new Error("Missing isolated test session.");
  await context.addCookies([{ name: "better-auth.session_token", value, url: "http://127.0.0.1:33181" }]);
});

test("empty dashboard uses real data and navigation opens transactions", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Debt dashboard" })).toBeVisible();
  await expect(page.getByText("Actual ledger data · MMK · Asia/Yangon")).toBeVisible();
  await expect(page.getByRole("link", { name: /Total Receivable 0 MMK/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Monthly money lent vs borrowed" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Debt status distribution" })).toBeVisible();
  await expect(page.getByText("No data for this view.")).toHaveCount(5);

  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Transactions" }).click();
  await expect(page.getByRole("heading", { name: "Transactions", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Transactions" })).toHaveAttribute("aria-current", "page");
});

test("mobile navigation opens, navigates, and closes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Open navigation" }).click();
  const dialog = page.getByRole("dialog", { name: "Navigation" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("link", { name: "Accounts" }).click();
  await expect(page.getByRole("heading", { name: "Accounts", exact: true })).toBeVisible();
  await expect(dialog).not.toBeVisible();
});

test("small screens do not overflow and the menu closes with Escape", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole("button", { name: "Open navigation" }).click();
  const dialog = page.getByRole("dialog", { name: "Navigation" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole("button", { name: "Open navigation" })).toBeFocused();
});

test("summary amounts fit at desktop and tablet breakpoints", async ({ page }) => {
  await page.goto("/");
  for (const width of [768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const amount = page.getByRole("link", { name: /Total Receivable 0 MMK/ }).getByText("0 MMK");
    const amountBox = await amount.boundingBox();
    const cardBox = await amount.locator("xpath=ancestor::div[@data-slot='card']").boundingBox();
    expect(amountBox).not.toBeNull();
    expect(cardBox).not.toBeNull();
    if (amountBox && cardBox) expect(amountBox.x + amountBox.width).toBeLessThanOrEqual(cardBox.x + cardBox.width);
    expect(await amount.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  }
});

test("dashboard filters, exact charts, metric links, and activity pagination use ledger records", async ({ page }) => {
  const ownerId = process.env.E2E_OWNER_ID;
  if (!ownerId) throw new Error("Missing isolated test owner.");
  const pool = new Pool({ connectionString: testDatabaseUrl() });
  try {
    const contactId = randomUUID();
    await pool.query(`INSERT INTO "Contact" ("id", "userId", "name", "contactType", "updatedAt") VALUES ($1, $2, 'Analytics contact', 'PERSONAL', now())`, [contactId, ownerId]);
    const addDebt = async (title: string, debtType: "RECEIVABLE" | "PAYABLE", principalAmount: string, currency = "MMK", dueDate: string | null = null) => {
      const id = randomUUID();
      await pool.query(`INSERT INTO "Debt" ("id", "userId", "contactId", "debtType", "title", "principalAmount", "currency", "startDate", "dueDate", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, $7, '2000-01-01', $8, now())`,
        [id, ownerId, contactId, debtType, title, principalAmount, currency, dueDate]);
      return id;
    };
    const receivable = await addDebt("Analytics receivable", "RECEIVABLE", "1000", "MMK", "2001-01-01");
    await addDebt("Analytics payable", "PAYABLE", "500");
    await addDebt("Analytics dollar", "RECEIVABLE", "12.50", "USD");
    for (let index = 0; index < 6; index++) await addDebt(`Analytics extra ${index}`, "RECEIVABLE", "10");
    await pool.query(`INSERT INTO "DebtPayment" ("id", "debtId", "userId", "currency", "amount", "paymentDate", "paymentMethod", "updatedAt") VALUES ($1, $2, $3, 'MMK', 300, '2000-01-02', 'CASH', now())`, [randomUUID(), receivable, ownerId]);
  } finally {
    await pool.end();
  }

  await page.goto("/");
  await expect(page.getByRole("link", { name: /Total Receivable 1,060 MMK/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Total Payable 500 MMK/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Total Receivable Outstanding 760 MMK/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Total Payments Received 300 MMK/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Total Overdue Receivables 700 MMK/ })).toBeVisible();
  const chart = page.locator("section").filter({ has: page.getByRole("heading", { name: "Monthly money lent vs borrowed" }) }).last();
  await chart.getByText("Exact values", { exact: true }).click();
  await expect(chart.getByRole("row", { name: /2000-01.*1,060 MMK.*500 MMK/ })).toBeVisible();
  await page.getByRole("link", { name: "Next activity" }).click();
  await expect(page.getByText("Activity page 2 · up to 5 entries per section")).toBeVisible();
  await page.getByRole("link", { name: "Previous activity" }).click();
  await expect(page.getByText("Activity page 1 · up to 5 entries per section")).toBeVisible();
  await page.getByRole("link", { name: /Total Payments Received 300 MMK/ }).click();
  await expect(page).toHaveURL(/\/debts\?scope=received/);
  await expect(page.getByRole("link", { name: /Analytics receivable/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Analytics payable/ })).toHaveCount(0);

  await page.goto("/?period=custom&currency=MMK&from=2000-01-03&to=2000-01-04");
  await expect(page.getByRole("link", { name: /Total Payments Received 0 MMK/ })).toBeVisible();
  const outstanding = page.getByRole("link", { name: /Total Receivable Outstanding 760 MMK/ });
  await expect(outstanding).not.toHaveAttribute("href", /from=/);
  await outstanding.click();
  await expect(page).toHaveURL(/\/debts\?scope=receivableOutstanding/);
  await expect(page.getByText("Current outstanding receivables · MMK")).toBeVisible();
  await page.goto("/?period=all&currency=USD");
  await expect(page.getByRole("link", { name: /Total Receivable 12.50 USD/ })).toBeVisible();
  await page.goto("/debts?scope=lent&scope=paid&currency=MMK");
  await expect(page.getByRole("alert").filter({ hasText: "Invalid debt filter." })).toBeVisible();
  await page.goto("/?period=custom&from=bad&to=2000-01-01");
  await expect(page.getByRole("alert").filter({ hasText: "Invalid dashboard filters" })).toBeVisible();
});

test("theme choice persists across reload", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("theme", "light"));
  await page.reload();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  const toggle = page.getByRole("button", { name: "Dark mode" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
});
