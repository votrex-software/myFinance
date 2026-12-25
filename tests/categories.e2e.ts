import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { defaultCategories } from "../src/lib/categories";
import { testDatabaseUrl } from "./support/test-database";

test.beforeEach(async ({ context }) => {
  const value = process.env.E2E_SESSION_COOKIE;
  if (!value) throw new Error("Missing isolated test session.");
  await context.addCookies([{ name: "better-auth.session_token", value, url: "http://127.0.0.1:33181" }]);
});

test("shows the default categories and protects category routes", async ({ page, browser }) => {
  await page.goto("/categories");
  for (const category of defaultCategories) {
    const group = page.getByRole("region", { name: category.type === "EXPENSE" ? "Expense categories" : "Income categories" });
    await expect(group.getByRole("heading", { name: category.name, exact: true })).toBeVisible();
  }
  const anonymous = await browser.newContext();
  try {
    const anonymousPage = await anonymous.newPage();
    await anonymousPage.goto("/categories");
    await expect(anonymousPage).toHaveURL(/\/login/);
    await anonymousPage.goto("/categories/new");
    await expect(anonymousPage).toHaveURL(/\/login/);
  } finally {
    await anonymous.close();
  }
});

test("creates, edits, summarizes, filters, and archives a category", async ({ page }) => {
  const userId = process.env.E2E_OWNER_ID;
  if (!userId) throw new Error("Missing isolated test owner.");
  const mmk = randomUUID();
  const usd = randomUUID();
  const pool = new Pool({ connectionString: testDatabaseUrl() });
  try {
    await pool.query(
      `INSERT INTO "Account" ("id", "userId", "name", "currency", "updatedAt")
       VALUES ($1, $3, 'Category MMK', 'MMK', now()), ($2, $3, 'Category USD', 'USD', now())`,
      [mmk, usd, userId],
    );
    await page.goto("/categories/new");
    await page.getByRole("textbox", { name: "Category name" }).fill("Category example");
    await page.getByLabel("Color").fill("#123456");
    await page.getByRole("combobox", { name: "Icon" }).selectOption("plane");
    await page.getByRole("button", { name: "Save category" }).click();
    await expect(page.getByRole("heading", { name: "Category example" })).toBeVisible();
    await expect(page.locator("svg.lucide-plane")).toHaveCSS("color", "rgb(18, 52, 86)");
    const categoryId = page.url().split("/").pop();
    if (!categoryId) throw new Error("Category detail URL has no ID.");

    await page.getByRole("link", { name: "Edit category" }).click();
    await page.getByRole("textbox", { name: "Category name" }).fill("Category renamed");
    await page.getByRole("combobox", { name: "Category type" }).selectOption("INCOME");
    await page.getByRole("button", { name: "Save category" }).click();
    await expect(page.getByRole("heading", { name: "Category renamed" })).toBeVisible();
    await expect(page.getByRole("paragraph").filter({ hasText: /^Income$/ })).toBeVisible();
    await page.getByRole("link", { name: "Edit category" }).click();
    await expect(page.getByRole("textbox", { name: "Category name" })).toHaveValue("Category renamed");
    await page.getByRole("combobox", { name: "Category type" }).selectOption("EXPENSE");
    await page.getByRole("button", { name: "Save category" }).click();
    await expect(page.getByRole("heading", { name: "Category renamed" })).toBeVisible();

    await page.goto("/transactions/new");
    await page.getByRole("combobox", { name: "Account", exact: true }).selectOption(mmk);
    await page.getByRole("combobox", { name: "Category (optional)" }).selectOption(categoryId);
    await page.getByRole("textbox", { name: "Amount (MMK)" }).fill("300");
    await page.getByLabel("Transaction date").fill("2099-01-01");
    await page.getByRole("textbox", { name: "Description" }).fill("Category future expense");
    await page.getByRole("button", { name: "Save transaction" }).click();
    await expect(page.getByRole("heading", { name: "Category future expense" })).toBeVisible();
    await pool.query(
      `INSERT INTO "Transaction" ("id", "userId", "accountId", "categoryId", "type", "currency", "amount", "description", "occurredAt", "voidedAt", "updatedAt")
       VALUES ($1, $4, $5, $7, 'EXPENSE', 'USD', 2.5, 'Category USD expense', now(), NULL, now()),
              ($2, $4, $6, $7, 'EXPENSE', 'MMK', 50, 'Category void', now(), now(), now()),
              ($3, $4, $6, $7, 'INCOME', 'MMK', 1000, 'Legacy income', now(), NULL, now())`,
      [randomUUID(), randomUUID(), randomUUID(), userId, usd, mmk, categoryId],
    );
    await page.goto(`/categories/${categoryId}`);
    await expect(page.getByText("300 MMK", { exact: true })).toBeVisible();
    await expect(page.getByText("2.50 USD", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "View transactions" }).click();
    await expect(page.getByRole("combobox", { name: "Category", exact: true })).toHaveValue(categoryId);
    await expect(page.getByRole("link", { name: /^Category future expense / })).toBeVisible();
    await page.goto(`/categories/${categoryId}/edit`);
    await expect(page.getByRole("combobox", { name: "Category type" })).toBeDisabled();
    await expect(page.getByText(/type is locked/)).toBeVisible();
    await page.getByRole("link", { name: "Cancel" }).click();
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Archive category" }).click();
    await expect(page.getByText("Expense · Archived")).toBeVisible();
    await expect(page.getByText("300 MMK", { exact: true })).toBeVisible();
    await page.goto("/transactions/new");
    await expect(page.getByRole("combobox", { name: "Category (optional)" }).locator(`option[value="${categoryId}"]`)).toHaveCount(0);
    await page.goto("/categories");
    await expect(page.getByRole("link", { name: /Category renamed/ })).toContainText("Archived");
  } finally {
    await pool.end();
  }
});
