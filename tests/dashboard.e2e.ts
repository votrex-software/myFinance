import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context }) => {
  const value = process.env.E2E_SESSION_COOKIE;
  if (!value) throw new Error("Missing isolated test session.");
  await context.addCookies([{ name: "better-auth.session_token", value, url: "http://127.0.0.1:33181" }]);
});

test("dashboard identifies sample data and navigation opens placeholders", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "A clearer view of your money." })).toBeVisible();
  await expect(page.getByText("Preview · Sample data only")).toBeVisible();
  await expect(page.getByText("1,500,000 MMK")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Income vs expense" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Expense breakdown" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recent transactions" })).toBeVisible();
  await expect(page.locator("svg.recharts-surface")).toHaveCount(2);

  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Transactions" }).click();
  await expect(page.getByRole("heading", { name: "Transactions is coming later" })).toBeVisible();
  await expect(page.getByText("No financial data is connected in this preview.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Transactions" })).toHaveAttribute("aria-current", "page");
});

test("mobile navigation opens, navigates, and closes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Open navigation" }).click();
  const dialog = page.getByRole("dialog", { name: "Navigation" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("link", { name: "Accounts" }).click();
  await expect(page.getByRole("heading", { name: "Accounts is coming later" })).toBeVisible();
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
    const amount = page.getByText("12,840,000 MMK");
    const amountBox = await amount.boundingBox();
    const cardBox = await amount.locator("xpath=ancestor::div[@data-slot='card']").boundingBox();
    expect(amountBox).not.toBeNull();
    expect(cardBox).not.toBeNull();
    if (amountBox && cardBox) expect(amountBox.x + amountBox.width).toBeLessThanOrEqual(cardBox.x + cardBox.width);
    expect(await amount.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  }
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
