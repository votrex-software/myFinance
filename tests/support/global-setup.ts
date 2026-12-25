import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { defaultCategories } from "../../src/lib/categories";
import { hashPassword } from "../../src/server/password";
import { testDatabaseUrl } from "./test-database";

export default async function globalSetup() {
  const pool = new Pool({ connectionString: testDatabaseUrl() });
  let ownerId: string | undefined;
  let isolated = false;
  let attemptedSignupEmail: string | undefined;
  const keys = [
    "127.0.0.1|/sign-in/email",
    "127.0.0.1|/sign-up/email",
    "127.0.0.1|/sign-out",
    "127.0.0.1|/get-session",
  ];

  async function cleanup() {
    try {
      if (ownerId) {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          await client.query(`ALTER TABLE "Reminder" DISABLE TRIGGER "Reminder_protect_history"`);
          await client.query(`DELETE FROM "Reminder" WHERE "userId" = $1`, [ownerId]);
          await client.query(`ALTER TABLE "Reminder" ENABLE TRIGGER "Reminder_protect_history"`);
          await client.query(`ALTER TABLE "DebtPaymentRevision" DISABLE TRIGGER "DebtPaymentRevision_immutable"`);
          await client.query(`DELETE FROM "DebtPaymentRevision" WHERE "paymentId" IN (SELECT "id" FROM "DebtPayment" WHERE "userId" = $1)`, [ownerId]);
          await client.query(`ALTER TABLE "DebtPaymentRevision" ENABLE TRIGGER "DebtPaymentRevision_immutable"`);
          await client.query(`DELETE FROM "EmailAttempt" WHERE "emailId" IN (SELECT "id" FROM "EmailLog" WHERE "userId" = $1)`, [ownerId]);
          await client.query(`DELETE FROM "EmailLog" WHERE "userId" = $1`, [ownerId]);
          await client.query(`ALTER TABLE "DebtPayment" DISABLE TRIGGER "DebtPayment_protect_history"`);
          await client.query(`DELETE FROM "DebtPayment" WHERE "userId" = $1`, [ownerId]);
          await client.query(`ALTER TABLE "DebtPayment" ENABLE TRIGGER "DebtPayment_protect_history"`);
          await client.query(`ALTER TABLE "Debt" DISABLE TRIGGER "Debt_protect_history"`);
          await client.query(`DELETE FROM "Debt" WHERE "userId" = $1`, [ownerId]);
          await client.query(`ALTER TABLE "Debt" ENABLE TRIGGER "Debt_protect_history"`);
          await client.query(`DELETE FROM "Contact" WHERE "userId" = $1`, [ownerId]);
          await client.query(`ALTER TABLE "TransactionRevision" DISABLE TRIGGER "TransactionRevision_immutable"`);
          await client.query(`DELETE FROM "TransactionRevision" WHERE "transactionId" IN (SELECT "id" FROM "Transaction" WHERE "userId" = $1)`, [ownerId]);
          await client.query(`ALTER TABLE "TransactionRevision" ENABLE TRIGGER "TransactionRevision_immutable"`);
          await client.query(`DELETE FROM "Transaction" WHERE "userId" = $1`, [ownerId]);
          await client.query(`DELETE FROM "RecurringTransaction" WHERE "userId" = $1`, [ownerId]);
          await client.query(`DELETE FROM "Account" WHERE "userId" = $1`, [ownerId]);
          await client.query(`DELETE FROM "Budget" WHERE "userId" = $1`, [ownerId]);
          await client.query(`DELETE FROM "Category" WHERE "userId" = $1`, [ownerId]);
          await client.query(`DELETE FROM "User" WHERE "id" = $1`, [ownerId]);
          await client.query("COMMIT");
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        } finally {
          client.release();
        }
      }
      if (attemptedSignupEmail) {
        await pool.query(`DELETE FROM "User" WHERE "email" = $1`, [attemptedSignupEmail]);
      }
      await pool.query(`DELETE FROM "AuthRateLimit" WHERE "key" = ANY($1::text[])`, [keys]);
    } finally {
      await pool.end();
    }
  }

  try {
    const existing = await pool.query<{ users: string; limits: string }>(
      `SELECT (SELECT count(*) FROM "User") AS users, (SELECT count(*) FROM "AuthRateLimit") AS limits`,
    );
    if (existing.rows[0].users !== "0" || existing.rows[0].limits !== "0") {
      throw new Error("The disposable test database must be empty before browser tests.");
    }
    isolated = true;
    attemptedSignupEmail = `${randomUUID()}@example.invalid`;
    const signup = await fetch("http://127.0.0.1:33181/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://127.0.0.1:33181" },
      body: JSON.stringify({ name: "Example", email: attemptedSignupEmail, password: randomBytes(32).toString("base64url") }),
    });
    process.env.E2E_EMPTY_SIGNUP_STATUS = String(signup.status);
    if (signup.ok) throw new Error("Public signup unexpectedly succeeded before provisioning.");
    const email = `${randomUUID()}@example.invalid`;
    const password = randomBytes(32).toString("base64url");
    const id = randomUUID();
    const passwordHash = await hashPassword(password);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(`INSERT INTO "User" ("id", "email", "updatedAt", "categoryDefaultsInitializedAt") VALUES ($1, $2, now(), now())`, [id, email]);
      for (const category of defaultCategories) {
        await client.query(
          `INSERT INTO "Category" ("id", "userId", "name", "type", "color", "icon", "updatedAt")
           VALUES ($1, $2, $3, $4, $5, $6, now())`,
          [randomUUID(), id, category.name, category.type, category.color, category.icon],
        );
      }
      await client.query(
        `INSERT INTO "AuthAccount" ("id", "accountId", "providerId", "userId", "password", "updatedAt")
         VALUES ($1, $2, 'credential', $3, $4, now())`,
        [randomUUID(), id, id, passwordHash],
      );
      await client.query("COMMIT");
      ownerId = id;
    } finally {
      client.release();
    }
    process.env.E2E_OWNER_ID = id;
    process.env.E2E_EMAIL = email;
    process.env.E2E_PASSWORD = password;

    const response = await fetch("http://127.0.0.1:33181/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://127.0.0.1:33181" },
      body: JSON.stringify({ email, password, rememberMe: true }),
    });
    if (!response.ok) throw new Error(`Test sign-in failed with status ${response.status}.`);
    const cookie = response.headers.getSetCookie().find((value) => value.startsWith("better-auth.session_token="));
    if (!cookie) throw new Error("Test sign-in did not set a session cookie.");
    process.env.E2E_SESSION_COOKIE = cookie.split(";", 1)[0].slice("better-auth.session_token=".length);
    return cleanup;
  } catch (error) {
    if (isolated) {
      await cleanup();
    } else {
      await pool.end();
    }
    throw error;
  }
}
