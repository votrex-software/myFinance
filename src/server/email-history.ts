import { randomUUID } from "node:crypto";
import type { PrismaClient } from "../generated/prisma/client";

export class EmailRetryError extends Error {}

export async function retryPaymentEmail(prisma: PrismaClient, userId: string, id: string) {
  const now = BigInt(Date.now());
  const cutoff = now - BigInt(60_000);
  const [limit] = await prisma.$queryRaw<{ count: number }[]>`
      INSERT INTO "AuthRateLimit" ("id", "key", "count", "lastRequest")
      VALUES (${randomUUID()}::uuid, ${`email-retry:${userId}`}, 1, ${now})
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN "AuthRateLimit"."lastRequest" < ${cutoff} THEN 1 ELSE "AuthRateLimit"."count" + 1 END,
        "lastRequest" = CASE WHEN "AuthRateLimit"."lastRequest" < ${cutoff} THEN ${now} ELSE "AuthRateLimit"."lastRequest" END
      RETURNING "count"
    `;
  if (!limit || limit.count > 3) throw new EmailRetryError("Too many retry requests. Try again later.");
  await prisma.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "EmailLog" WHERE "id" = ${id}::uuid AND "userId" = ${userId}::uuid FOR UPDATE`;
    if (!locked) throw new EmailRetryError("Notification not found.");
    const email = await tx.emailLog.findUniqueOrThrow({ where: { id }, include: { payment: true } });
    if (email.status !== "FAILED" || email.providerMessageId || email.payment.voidedAt || email.attemptCount >= 5
      || (email.firstAttemptAt && Date.now() - email.firstAttemptAt.getTime() >= 23 * 60 * 60 * 1000)) {
      throw new EmailRetryError("This notification cannot be retried safely. Check Resend if delivery is uncertain.");
    }
    await tx.emailLog.update({ where: { id }, data: { status: "PENDING", errorMessage: null, nextAttemptAt: null } });
  });
}
