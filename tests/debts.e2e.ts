import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context }) => {
  const value = process.env.E2E_SESSION_COOKIE;
  if (!value) throw new Error("Missing isolated test session.");
  await context.addCookies([{ name: "better-auth.session_token", value, url: "http://127.0.0.1:33181" }]);
});

test("manages contacts and a protected debt ledger", async ({ page }) => {
  await page.goto("/contacts/new");
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Ledger business");
  await page.getByRole("combobox", { name: "Contact type" }).selectOption("BUSINESS");
  await page.getByRole("textbox", { name: "Email (optional)" }).fill("ledger@example.invalid");
  await page.getByRole("button", { name: "Save contact" }).click();
  await expect(page.getByRole("heading", { name: "Ledger business" })).toBeVisible();
  const contactUrl = page.url();
  await page.getByRole("link", { name: "Edit contact" }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Ledger business edited");
  await page.getByRole("button", { name: "Save contact" }).click();
  await expect(page.getByRole("heading", { name: "Ledger business edited" })).toBeVisible();
  await page.goto("/contacts");
  await page.getByRole("textbox", { name: "Search by name" }).fill("business edited");
  await page.getByRole("combobox", { name: "Contact type" }).selectOption("BUSINESS");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByRole("link", { name: /Ledger business edited/ })).toBeVisible();

  await page.goto("/debts/new");
  await page.getByRole("combobox", { name: "Contact", exact: true }).selectOption({ label: "Ledger business edited" });
  await page.getByRole("textbox", { name: "Original principal" }).fill("1.5");
  await page.getByRole("textbox", { name: "Title" }).fill("Ledger receivable");
  await page.getByLabel("Start date").fill("2000-01-01");
  await page.getByLabel("Due date (optional)").fill("2001-01-01");
  await page.getByRole("button", { name: "Save debt" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "positive amount" })).toBeVisible();
  await page.getByRole("textbox", { name: "Original principal" }).fill("1500000");
  await page.getByRole("button", { name: "Save debt" }).click();
  await expect(page.getByRole("heading", { name: "Ledger receivable" })).toBeVisible();
  await expect(page.getByText("Receivable · OVERDUE")).toBeVisible();
  await expect(page.getByText("1,500,000 MMK", { exact: true })).toHaveCount(2);
  const debtUrl = page.url();
  await page.getByRole("link", { name: "Edit debt" }).click();
  await page.getByRole("textbox", { name: "Title" }).fill("Edited receivable");
  await expect(page.getByRole("textbox", { name: "Original principal" })).toHaveCount(0);
  await page.getByRole("button", { name: "Save debt" }).click();
  await expect(page.getByRole("heading", { name: "Edited receivable" })).toBeVisible();
  await page.goto(contactUrl);
  await expect(page.getByRole("link", { name: /Edited receivable/ })).toBeVisible();
  await page.goto(debtUrl);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Archive debt" }).click();
  await expect(page.getByText("Receivable · OVERDUE · Archived")).toBeVisible();
  await page.goto("/debts");
  await page.getByRole("combobox", { name: "Filter debts" }).selectOption("OVERDUE");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByRole("link", { name: /Edited receivable/ })).toContainText("Archived");
  await page.getByRole("combobox", { name: "Filter debts" }).selectOption("PAID");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByRole("link", { name: /Edited receivable/ })).toHaveCount(0);

  await page.goto("/debts/new");
  await page.getByRole("combobox", { name: "Contact", exact: true }).selectOption({ label: "Ledger business edited" });
  await page.getByRole("combobox", { name: "Debt type" }).selectOption("PAYABLE");
  await page.getByRole("textbox", { name: "Currency" }).fill("USD");
  await page.getByRole("textbox", { name: "Original principal" }).fill("12.50");
  await page.getByRole("textbox", { name: "Title" }).fill("Ledger payable");
  await page.getByRole("button", { name: "Save debt" }).click();
  await expect(page.getByRole("heading", { name: "Ledger payable" })).toBeVisible();
  await expect(page.getByText("Payable · ACTIVE")).toBeVisible();
  await expect(page.getByText("12.50 USD", { exact: true })).toHaveCount(2);
  await page.goto("/debts?filter=PAYABLE");
  await expect(page.getByRole("link", { name: /Ledger payable/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Edited receivable/ })).toHaveCount(0);

  await page.goto(contactUrl);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete contact" }).click();
  await expect(page.getByText("Business · Archived")).toBeVisible();

  await page.goto("/contacts/new");
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Unreferenced contact");
  await page.getByRole("button", { name: "Save contact" }).click();
  await expect(page.getByRole("heading", { name: "Unreferenced contact" })).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete contact" }).click();
  await expect(page).toHaveURL(/\/contacts$/);
  await expect(page.getByRole("link", { name: /Unreferenced contact/ })).toHaveCount(0);
});

test("protects the ledger from anonymous access", async ({ browser }) => {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    for (const path of ["/contacts", "/contacts/new", "/debts", "/debts/new"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login/);
    }
  } finally {
    await context.close();
  }
});
