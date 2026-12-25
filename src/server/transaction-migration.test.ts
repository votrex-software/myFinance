import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";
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
        const sql = await readFile(`prisma/migrations/${migration}/migration.sql`, "utf8");
        await client.query(sql.replace(/^BEGIN;\s*/, "").replace(/\s*COMMIT;\s*$/, ""));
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
        const sql = await readFile(`prisma/migrations/${migration}/migration.sql`, "utf8");
        await client.query(sql.replace(/^BEGIN;\s*/, "").replace(/\s*COMMIT;\s*$/, ""));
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
});
