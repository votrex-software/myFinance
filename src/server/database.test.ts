import "dotenv/config";

import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool, type PoolClient } from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "../generated/prisma/client";
import { testDatabaseUrl } from "../../tests/support/test-database";

const connectionString = testDatabaseUrl();

const pool = new Pool({ connectionString });
let client: PoolClient;
let userId: string;
let accountId: string;
let destinationId: string;
let foreignAccountId: string;
let usdAccountId: string;
let categoryId: string;

beforeEach(async () => {
  client = await pool.connect();
  await client.query("BEGIN");
  userId = randomUUID();
  accountId = randomUUID();
  destinationId = randomUUID();
  foreignAccountId = randomUUID();
  usdAccountId = randomUUID();
  categoryId = randomUUID();

  await client.query(
    `INSERT INTO "User" ("id", "email", "updatedAt") VALUES ($1, $2, now())`,
    [userId, `${userId}@example.invalid`],
  );
  await client.query(
    `INSERT INTO "Account" ("id", "userId", "name", "currency", "updatedAt")
     VALUES ($1, $2, 'Source', 'MMK', now()), ($3, $2, 'Destination', 'MMK', now()),
            ($4, $2, 'USD', 'USD', now())`,
    [accountId, userId, destinationId, usdAccountId],
  );
  await client.query(
    `INSERT INTO "Category" ("id", "userId", "name", "type", "updatedAt")
     VALUES ($1, $2, 'Expense', 'EXPENSE', now())`,
    [categoryId, userId],
  );
});

afterEach(async () => {
  if (client) {
    try {
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
  }
});

afterAll(async () => {
  await pool.end();
});

async function insertTransaction(
  amount: string,
  type: "INCOME" | "EXPENSE" | "TRANSFER",
  destination: string | null = null,
  category: string | null = null,
) {
  return client.query(
    `INSERT INTO "Transaction"
     ("id", "userId", "accountId", "destinationAccountId", "categoryId", "type", "amount", "occurredAt", "updatedAt",
      "destinationCurrency", "destinationAmount", "exchangeRate")
     VALUES ($1, $2, $3, $4, $5, $6::"TransactionType", $7::numeric, now(), now(),
       CASE WHEN $6::"TransactionType" = 'TRANSFER' THEN 'MMK' END,
       CASE WHEN $6::"TransactionType" = 'TRANSFER' THEN $7::numeric END,
       CASE WHEN $6::"TransactionType" = 'TRANSFER' THEN 1 END)`,
    [randomUUID(), userId, accountId, destination, category, type, amount],
  );
}

describe("database foundation", () => {
  it("connects through the Prisma PostgreSQL adapter", async () => {
    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
    try {
      const result = await prisma.$queryRaw<{ value: number }[]>`SELECT 1 AS value`;
      expect(result[0].value).toBe(1);
    } finally {
      await prisma.$disconnect();
    }
  });

  it("defaults users to MMK and Asia/Yangon", async () => {
    const result = await client.query(
      `SELECT "currency", "timezone" FROM "User" WHERE "id" = $1`,
      [userId],
    );
    expect(result.rows[0]).toEqual({ currency: "MMK", timezone: "Asia/Yangon" });
  });

  it.each(["0", "-1", "1.5", "1.00001", "NaN", "Infinity"])("rejects invalid MMK transaction amount %s", async (amount) => {
    await expect(insertTransaction(amount, "EXPENSE")).rejects.toMatchObject({ code: "23514" });
  });

  it("accepts a transfer between owned accounts in the same currency", async () => {
    await expect(insertTransaction("1000", "TRANSFER", destinationId)).resolves.toMatchObject({ rowCount: 1 });
  });

  it.each([
    ["missing destination", "missing"],
    ["same account", "same"],
    ["unknown account", "foreign"],
    ["different currency", "different"],
  ])("rejects a transfer with %s", async (_, scenario) => {
    const destination = scenario === "same" ? accountId
      : scenario === "foreign" ? foreignAccountId
        : scenario === "different" ? usdAccountId : null;
    await expect(insertTransaction("1000", "TRANSFER", destination)).rejects.toMatchObject({
      code: scenario === "foreign" || scenario === "different" ? "23503" : "23514",
    });
  });

  it("rejects transfer categories and destinations on expenses", async () => {
    await expect(insertTransaction("1000", "TRANSFER", destinationId, categoryId))
      .rejects.toMatchObject({ code: "23514" });
  });

  it("rejects a destination on an expense", async () => {
    await expect(insertTransaction("1000", "EXPENSE", destinationId))
      .rejects.toMatchObject({ code: "23514" });
  });

  it("restricts deletion of accounts with financial history", async () => {
    await insertTransaction("1000", "EXPENSE", null, categoryId);
    await expect(client.query(`DELETE FROM "Account" WHERE "id" = $1`, [accountId]))
      .rejects.toMatchObject({ code: "23503" });
  });

  it("rejects a second owner", async () => {
    const id = randomUUID();
    await expect(client.query(
      `INSERT INTO "User" ("id", "email", "updatedAt") VALUES ($1, $2, now())`,
      [id, `${id}@example.invalid`],
    )).rejects.toMatchObject({ code: "23505" });
  });

  it("rejects reversed budget dates", async () => {
    await expect(client.query(
      `INSERT INTO "Budget" ("id", "userId", "categoryId", "amount", "startDate", "endDate", "updatedAt")
       VALUES ($1, $2, $3, 1000, '2026-02-01', '2026-01-01', now())`,
      [randomUUID(), userId, categoryId],
    )).rejects.toMatchObject({ code: "23514" });
  });

  it("rejects a zero recurring interval", async () => {
    await expect(client.query(
      `INSERT INTO "RecurringTransaction"
       ("id", "userId", "accountId", "type", "amount", "frequency", "interval", "nextRunAt", "updatedAt")
       VALUES ($1, $2, $3, 'EXPENSE', 1000, 'MONTHLY', 0, now(), now())`,
      [randomUUID(), userId, accountId],
    )).rejects.toMatchObject({ code: "23514" });
  });
});
