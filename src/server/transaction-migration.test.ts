import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Pool, type PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { defaultCategories } from "../lib/categories";
import { testDatabaseUrl } from "../../tests/support/test-database";

const pool = new Pool({ connectionString: testDatabaseUrl() });
const migrations = [
  "20261225044548_init",
  "20261225044745_prevent_amount_rounding",
  "20261225053000_add_auth",
  "20261225060000_add_account_management",
  "20261225061838_add_transaction_management",
  "20261225062000_guard_transaction_revisions",
  "20261225062500_finite_transaction_amounts",
];

async function applyMigration(client: PoolClient, migration: string) {
  const sql = await readFile(`prisma/migrations/${migration}/migration.sql`, "utf8");
  await client.query(sql.replace(/^BEGIN;\s*/, "").replace(/\s*COMMIT;\s*$/, ""));
}

afterAll(async () => { await pool.end(); });

describe("transaction migration", () => {
  it("preserves existing income and backfills both sides of existing transfers", async () => {
    const client = await pool.connect();
    const schema = `migration_test_${randomUUID().replaceAll("-", "")}`;
    try {
      await client.query("BEGIN");
      await client.query(`CREATE SCHEMA "${schema}"`);
      await client.query(`SET LOCAL search_path TO "${schema}", pg_catalog`);
      for (const migration of migrations.slice(0, 4)) {
        await applyMigration(client, migration);
      }
      const owner = randomUUID();
      const source = randomUUID();
      const destination = randomUUID();
      const transfer = randomUUID();
      const income = randomUUID();
      await client.query(`INSERT INTO "User" ("id", "email", "updatedAt") VALUES ($1, $2, now())`, [owner, `${owner}@example.invalid`]);
      await client.query(`INSERT INTO "Account" ("id", "userId", "name", "updatedAt") VALUES ($1, $3, 'Source', now()), ($2, $3, 'Destination', now())`, [source, destination, owner]);
      await client.query(
        `INSERT INTO "Transaction" ("id", "userId", "accountId", "destinationAccountId", "type", "amount", "description", "occurredAt", "updatedAt")
         VALUES ($1, $3, $4, $5, 'TRANSFER', 1234, 'Existing transfer', now(), now()),
                ($2, $3, $4, NULL, 'INCOME', 500, 'Existing income', now(), now())`,
        [transfer, income, owner, source, destination],
      );
      for (const migration of migrations.slice(4)) {
        await applyMigration(client, migration);
      }
      const result = await client.query(
        `SELECT "type", "amount"::text, "description", "destinationCurrency", "destinationAmount"::text, "exchangeRate"::text, "voidedAt"
         FROM "Transaction" WHERE "id" = $1`,
        [transfer],
      );
      expect(result.rows[0]).toEqual({
        type: "TRANSFER", amount: "1234", description: "Existing transfer",
        destinationCurrency: "MMK", destinationAmount: "1234", exchangeRate: "1", voidedAt: null,
      });
      const retained = await client.query(`SELECT "amount"::text, "description", "voidedAt" FROM "Transaction" WHERE "id" = $1`, [income]);
      expect(retained.rows[0]).toEqual({ amount: "500", description: "Existing income", voidedAt: null });
    } finally {
      try {
        await client.query("ROLLBACK");
      } finally {
        client.release();
      }
    }
  });

  it("preserves existing categories and backfills revision references while adding missing defaults", async () => {
    const client = await pool.connect();
    const schema = `migration_test_${randomUUID().replaceAll("-", "")}`;
    try {
      await client.query("BEGIN");
      await client.query(`CREATE SCHEMA "${schema}"`);
      await client.query(`SET LOCAL search_path TO "${schema}", pg_catalog`);
      for (const migration of migrations) await applyMigration(client, migration);
      const owner = randomUUID();
      const account = randomUUID();
      const food = randomUUID();
      const salary = randomUUID();
      const transaction = randomUUID();
      const revision = randomUUID();
      await client.query(`INSERT INTO "User" ("id", "email", "updatedAt") VALUES ($1, $2, now())`, [owner, `${owner}@example.invalid`]);
      await client.query(`INSERT INTO "Account" ("id", "userId", "name", "updatedAt") VALUES ($1, $2, 'Cash', now())`, [account, owner]);
      await client.query(
        `INSERT INTO "Category" ("id", "userId", "name", "type", "archivedAt", "updatedAt")
         VALUES ($1, $3, ' food ', 'EXPENSE', NULL, now()), ($2, $3, 'Salary', 'INCOME', now(), now())`,
        [food, salary, owner],
      );
      await client.query(
        `INSERT INTO "Transaction" ("id", "userId", "accountId", "type", "amount", "occurredAt", "updatedAt")
         VALUES ($1, $2, $3, 'EXPENSE', 100, now(), now())`,
        [transaction, owner, account],
      );
      const oldSnapshot = { categoryId: food, amount: "100" };
      await client.query(
        `INSERT INTO "TransactionRevision" ("id", "transactionId", "action", "snapshot") VALUES ($1, $2, 'EDIT', $3::jsonb)`,
        [revision, transaction, JSON.stringify(oldSnapshot)],
      );
      await applyMigration(client, "20261225064103_add_category_management");
      const categories = await client.query<{ name: string; type: string; color: string; icon: string; archivedAt: Date | null; id: string }>(
        `SELECT "id", "name", "type", "color", "icon", "archivedAt" FROM "Category" WHERE "userId" = $1`, [owner],
      );
      expect(categories.rows).toHaveLength(15);
      expect(categories.rows.find((row) => row.id === food)).toMatchObject({ name: " food ", type: "EXPENSE", archivedAt: null });
      expect(categories.rows.find((row) => row.id === salary)?.archivedAt).not.toBeNull();
      expect(categories.rows.map((row) => `${row.type}:${row.name.trim().toLowerCase()}`))
        .toEqual(expect.arrayContaining(defaultCategories.map((row) => `${row.type}:${row.name.toLowerCase()}`)));
      for (const expected of defaultCategories.filter((row) => row.name !== "Food" && row.name !== "Salary")) {
        expect(categories.rows).toContainEqual(expect.objectContaining(expected));
      }
      const ownerRow = await client.query(`SELECT "categoryDefaultsInitializedAt" FROM "User" WHERE "id" = $1`, [owner]);
      expect(ownerRow.rows[0].categoryDefaultsInitializedAt).not.toBeNull();
      const revisionRow = await client.query(`SELECT "categoryId", "snapshot" FROM "TransactionRevision" WHERE "id" = $1`, [revision]);
      expect(revisionRow.rows[0]).toEqual({ categoryId: food, snapshot: oldSnapshot });
      await client.query("SAVEPOINT verify_guard");
      await expect(client.query(`UPDATE "TransactionRevision" SET "action" = 'VOID' WHERE "id" = $1`, [revision])).rejects.toThrow("immutable");
      await client.query("ROLLBACK TO SAVEPOINT verify_guard");
      await expect(client.query(`DELETE FROM "Category" WHERE "id" = $1`, [food])).rejects.toMatchObject({ code: "23503" });
    } finally {
      try {
        await client.query("ROLLBACK");
      } finally {
        client.release();
      }
    }
  });

  it("adds the debt ledger without altering existing financial records", async () => {
    const client = await pool.connect();
    const schema = `migration_test_${randomUUID().replaceAll("-", "")}`;
    try {
      await client.query("BEGIN");
      await client.query(`CREATE SCHEMA "${schema}"`);
      await client.query(`SET LOCAL search_path TO "${schema}", pg_catalog`);
      for (const migration of migrations) await applyMigration(client, migration);
      await applyMigration(client, "20261225064103_add_category_management");
      const owner = randomUUID();
      const account = randomUUID();
      const category = randomUUID();
      const transaction = randomUUID();
      await client.query(`INSERT INTO "User" ("id", "email", "updatedAt") VALUES ($1, $2, now())`, [owner, `${owner}@example.invalid`]);
      await client.query(`INSERT INTO "Account" ("id", "userId", "name", "openingBalance", "updatedAt") VALUES ($1, $2, 'Cash', 900, now())`, [account, owner]);
      await client.query(`INSERT INTO "Category" ("id", "userId", "name", "type", "updatedAt") VALUES ($1, $2, 'Food', 'EXPENSE', now())`, [category, owner]);
      await client.query(`INSERT INTO "Transaction" ("id", "userId", "accountId", "categoryId", "type", "amount", "description", "occurredAt", "updatedAt") VALUES ($1, $2, $3, $4, 'EXPENSE', 50, 'Lunch', now(), now())`, [transaction, owner, account, category]);
      const before = await client.query(`SELECT row_to_json(t) AS row FROM "Transaction" t WHERE "id" = $1`, [transaction]);
      await applyMigration(client, "20261225070000_add_contacts_and_debts");
      const after = await client.query(`SELECT row_to_json(t) AS row FROM "Transaction" t WHERE "id" = $1`, [transaction]);
      expect(after.rows).toEqual(before.rows);
      expect((await client.query(`SELECT "openingBalance"::text FROM "Account" WHERE "id" = $1`, [account])).rows[0].openingBalance).toBe("900");
      expect((await client.query(`SELECT count(*)::int AS count FROM "Debt"`)).rows[0].count).toBe(0);
    } finally {
      try { await client.query("ROLLBACK"); } finally { client.release(); }
    }
  });

  it("adds payments without changing existing debts or financial records", async () => {
    const client = await pool.connect();
    const schema = `migration_test_${randomUUID().replaceAll("-", "")}`;
    try {
      await client.query("BEGIN");
      await client.query(`CREATE SCHEMA "${schema}"`);
      await client.query(`SET LOCAL search_path TO "${schema}", pg_catalog`);
      for (const migration of migrations) await applyMigration(client, migration);
      await applyMigration(client, "20261225064103_add_category_management");
      await applyMigration(client, "20261225070000_add_contacts_and_debts");
      const owner = randomUUID();
      const contact = randomUUID();
      const debt = randomUUID();
      await client.query(`INSERT INTO "User" ("id", "email", "updatedAt") VALUES ($1, $2, now())`, [owner, `${owner}@example.invalid`]);
      await client.query(`INSERT INTO "Contact" ("id", "userId", "name", "contactType", "updatedAt") VALUES ($1, $2, 'Contact', 'PERSONAL', now())`, [contact, owner]);
      await client.query(`INSERT INTO "Debt" ("id", "userId", "contactId", "debtType", "title", "principalAmount", "currency", "startDate", "updatedAt") VALUES ($1, $2, $3, 'RECEIVABLE', 'Existing', 12345, 'MMK', '2020-01-01', now())`, [debt, owner, contact]);
      const before = await client.query(`SELECT row_to_json(d) AS row FROM "Debt" d WHERE "id" = $1`, [debt]);
      await applyMigration(client, "20261225080000_add_debt_payments");
      const after = await client.query(`SELECT row_to_json(d) AS row FROM "Debt" d WHERE "id" = $1`, [debt]);
      expect(after.rows).toEqual(before.rows);
      expect((await client.query(`SELECT count(*)::int AS count FROM "DebtPayment"`)).rows[0].count).toBe(0);
    } finally {
      try { await client.query("ROLLBACK"); } finally { client.release(); }
    }
  });
});
