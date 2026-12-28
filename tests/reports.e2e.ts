import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { Pool } from "pg";
import { testDatabaseUrl } from "./support/test-database";

test.beforeEach(async ({ context }) => {
  const value = process.env.E2E_SESSION_COOKIE;
  if (!value) throw new Error("Missing isolated test session.");
  await context.addCookies([{ name: "better-auth.session_token", value, url: "http://127.0.0.1:33181" }]);
});

test("reports and exports use the same filters and protect financial data", async ({ page, browser }) => {
  const ownerId = process.env.E2E_OWNER_ID;
  if (!ownerId) throw new Error("Missing isolated test owner.");
  const contactId = randomUUID();
  const debtId = randomUUID();
  const pool = new Pool({ connectionString: testDatabaseUrl() });
  try {
    await pool.query(`INSERT INTO "Contact" ("id", "userId", "name", "contactType", "updatedAt") VALUES ($1, $2, $3, 'PERSONAL', now())`, [contactId, ownerId, '=မြန်မာ "Contact"']);
    await pool.query(`INSERT INTO "Debt" ("id", "userId", "contactId", "debtType", "title", "principalAmount", "currency", "startDate", "dueDate", "updatedAt") VALUES ($1, $2, $3, 'RECEIVABLE', 'Report test debt', 100, 'MMK', '2000-01-01', '2000-01-31', now())`, [debtId, ownerId, contactId]);
    for (const [amount, date, method, reference, transactionId] of [["20", "2000-01-10", "BANK_TRANSFER", '=SUM(1,2)', "TXN-BANK-REPORT"], ["30", "2000-02-01", "CASH", "cash", ""]]) {
      await pool.query(`INSERT INTO "DebtPayment" ("id", "debtId", "userId", "currency", "amount", "paymentDate", "paymentMethod", "transactionId", "referenceNumber", "updatedAt") VALUES ($1, $2, $3, 'MMK', $4, $5, $6, $7, $8, now())`, [randomUUID(), debtId, ownerId, amount, date, method, transactionId, reference]);
    }
  } finally {
    await pool.end();
  }
  const query = `contact=${contactId}&from=2000-01-01&to=2000-01-31&method=BANK_TRANSFER&currency=MMK`;
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(`/reports?${query}`);
  await expect(page.getByRole("heading", { name: "Reports", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const summary = page.locator("section").filter({ has: page.getByRole("heading", { name: "Debt summary" }) });
  await expect(summary.locator("div").filter({ has: page.getByText("Outstanding receivables (current)", { exact: true }) }).getByText("50 MMK", { exact: true })).toBeVisible();
  await expect(summary.locator("div").filter({ has: page.getByText("Repayments received (period)", { exact: true }) }).getByText("20 MMK", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Overdue debts", exact: true })).toBeVisible();
  const csv = await page.request.get(`/api/reports/payments/csv?${query}`);
  expect(csv.status()).toBe(200);
  expect(csv.headers()["cache-control"]).toContain("no-store");
  expect(csv.headers()["content-type"]).toContain("text/csv");
  const body = await csv.text();
  expect(body).toContain('"20 MMK"');
  expect(body).not.toContain('"30 MMK"');
  expect(body).toContain(`"'=မြန်မာ ""Contact"""`);
  expect(body).toContain(`"'=SUM(1,2)"`);
  expect(body).toContain('"Transaction ID"');
  expect(body).toContain('"TXN-BANK-REPORT"');
  const pdfResponse = await page.request.get(`/api/reports/payments/pdf?${query}`);
  expect(pdfResponse.status()).toBe(200);
  expect(pdfResponse.headers()["content-type"]).toContain("application/pdf");
  const pdf = await getDocument({ data: new Uint8Array(await pdfResponse.body()), disableFontFace: true, useSystemFonts: true }).promise;
  const text = (await (await pdf.getPage(1)).getTextContent()).items.map((item) => "str" in item ? item.str : "").join(" ");
  expect(text).toContain("20 MMK");
  expect(text).toContain("50 MMK");
  expect(text).toContain("န်မာ");
  expect((await page.request.get(`/api/reports/payments/csv?${query}&type=PAYABLE&type=RECEIVABLE`)).status()).toBe(400);
  const missingContact = await page.request.get(`/api/reports/debts/csv?contact=${randomUUID()}`);
  expect(missingContact.status()).toBe(200);
  expect(await missingContact.text()).not.toContain("Report test debt");
  const unsupportedId = randomUUID();
  const unsupportedPool = new Pool({ connectionString: testDatabaseUrl() });
  try {
    await unsupportedPool.query(`INSERT INTO "Contact" ("id", "userId", "name", "contactType", "updatedAt") VALUES ($1, $2, 'Emoji 😀', 'PERSONAL', now())`, [unsupportedId, ownerId]);
  } finally {
    await unsupportedPool.end();
  }
  const unsupported = await page.request.get(`/api/reports/contacts/pdf?contact=${unsupportedId}`);
  expect(unsupported.status()).toBe(422);
  expect((await unsupported.json()).error).toContain("Use CSV");
  expect((await page.request.get(`/api/reports/contacts/csv?contact=${unsupportedId}`)).status()).toBe(200);
  const stranger = await browser.newContext();
  try {
    expect((await stranger.request.get("http://127.0.0.1:33181/api/reports/payments/csv")).status()).toBe(401);
    expect((await stranger.request.get("http://127.0.0.1:33181/api/reports/summary/pdf")).status()).toBe(401);
  } finally {
    await stranger.close();
  }
});

test("paginates large reports and rejects oversized PDF exports rather than truncating", async ({ page }) => {
  const ownerId = process.env.E2E_OWNER_ID;
  if (!ownerId) throw new Error("Missing isolated test owner.");
  const contactId = randomUUID();
  const pool = new Pool({ connectionString: testDatabaseUrl() });
  try {
    await pool.query(`INSERT INTO "Contact" ("id", "userId", "name", "contactType", "updatedAt") VALUES ($1, $2, 'Pagination contact', 'BUSINESS', now())`, [contactId, ownerId]);
    await pool.query(`INSERT INTO "Debt" ("id", "userId", "contactId", "debtType", "title", "principalAmount", "currency", "startDate", "updatedAt")
      SELECT gen_random_uuid(), $1::uuid, $2::uuid, CASE WHEN n = 301 THEN 'RECEIVABLE'::"DebtType" ELSE 'PAYABLE'::"DebtType" END,
        'Bulk debt ' || n, 1, 'MMK', '2020-01-01', now() FROM generate_series(1, 301) n`, [ownerId, contactId]);
  } finally {
    await pool.end();
  }
  await page.goto(`/reports?contact=${contactId}`);
  await expect(page.getByRole("link", { name: "Next debts" })).toBeVisible();
  await page.getByRole("link", { name: "Next debts" }).click();
  await expect(page.getByRole("link", { name: "Previous debts" })).toBeVisible();
  const pdf = await page.request.get(`/api/reports/debts/pdf?contact=${contactId}`);
  expect(pdf.status()).toBe(413);
  expect((await pdf.json()).error).toContain("300 rows");
  const maxPdf = await page.request.get(`/api/reports/debts/pdf?contact=${contactId}&type=PAYABLE`);
  expect(maxPdf.status()).toBe(200);
  const document = await getDocument({ data: new Uint8Array(await maxPdf.body()), disableFontFace: true, useSystemFonts: true }).promise;
  const pages = await Promise.all(Array.from({ length: document.numPages }, async (_, index) => {
    const content = await (await document.getPage(index + 1)).getTextContent();
    return content.items.map((item) => "str" in item ? item.str : "").join(" ");
  }));
  expect((pages.join(" ").match(/Bulk debt /g) ?? [])).toHaveLength(300);
  const csv = await page.request.get(`/api/reports/debts/csv?contact=${contactId}`);
  expect(csv.status()).toBe(200);
  expect((await csv.text()).split("\r\n")).toHaveLength(303);
  const extraPool = new Pool({ connectionString: testDatabaseUrl() });
  try {
    await extraPool.query(`INSERT INTO "Debt" ("id", "userId", "contactId", "debtType", "title", "principalAmount", "currency", "startDate", "updatedAt")
      SELECT gen_random_uuid(), $1::uuid, $2::uuid, 'PAYABLE', 'Bulk debt ' || n, 1, 'MMK', '2020-01-01', now() FROM generate_series(302, 5000) n`, [ownerId, contactId]);
    const atLimit = await page.request.get(`/api/reports/debts/csv?contact=${contactId}`);
    expect(atLimit.status()).toBe(200);
    expect((await atLimit.text()).split("\r\n")).toHaveLength(5002);
    await extraPool.query(`INSERT INTO "Debt" ("id", "userId", "contactId", "debtType", "title", "principalAmount", "currency", "startDate", "updatedAt")
      VALUES (gen_random_uuid(), $1, $2, 'PAYABLE', 'Bulk debt 5001', 1, 'MMK', '2020-01-01', now())`, [ownerId, contactId]);
    const overLimit = await page.request.get(`/api/reports/debts/csv?contact=${contactId}`);
    expect(overLimit.status()).toBe(413);
    expect((await overLimit.json()).error).toContain("5000 rows");
  } finally {
    await extraPool.end();
  }
});
