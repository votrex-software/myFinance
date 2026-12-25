import { Resend } from "resend";
import { z } from "zod";
import { Prisma, type EmailStatus, type PrismaClient } from "../generated/prisma/client";

const eventTypeSchema = z.object({ type: z.string().max(100) }).passthrough();
const eventSchema = z.object({
  type: z.string().max(100),
  data: z.object({ email_id: z.string().min(1).max(200) }).passthrough(),
}).passthrough();

const statuses: Record<string, EmailStatus> = {
  "email.sent": "SENT",
  "email.delivered": "DELIVERED",
  "email.delivery_delayed": "DELIVERY_DELAYED",
  "email.bounced": "BOUNCED",
  "email.complained": "COMPLAINED",
  "email.failed": "FAILED",
};
const priority: Partial<Record<EmailStatus, number>> = {
  PENDING: 0, PROCESSING: 0, UNCERTAIN: 0, SENT: 1, DELIVERY_DELAYED: 2,
  FAILED: 3, DELIVERED: 4, BOUNCED: 5, COMPLAINED: 6,
};

export function verifyResendWebhook(payload: string, headers: { id: string; timestamp: string; signature: string }, secret: string) {
  const client = new Resend("webhook-verification-only");
  return client.webhooks.verify({ payload, headers, webhookSecret: secret });
}

export async function processResendWebhook(prisma: PrismaClient, eventId: string, value: unknown) {
  const eventType = eventTypeSchema.safeParse(value);
  if (!eventType.success) return "invalid" as const;
  const status = statuses[eventType.data.type];
  if (!status) return "ignored" as const;
  const event = eventSchema.safeParse(value);
  if (!event.success) return "invalid" as const;
  try {
    return await prisma.$transaction(async (tx) => {
      if (await tx.emailWebhookEvent.findUnique({ where: { id: eventId } })) return "duplicate" as const;
      const email = await tx.emailLog.findUnique({ where: { providerMessageId: event.data.data.email_id } });
      if (!email) return "unmatched" as const;
      await tx.$queryRaw`SELECT "id" FROM "EmailLog" WHERE "id" = ${email.id}::uuid FOR UPDATE`;
      const current = await tx.emailLog.findUniqueOrThrow({ where: { id: email.id } });
      await tx.emailWebhookEvent.create({ data: { id: eventId, messageId: event.data.data.email_id, type: event.data.type } });
      if ((priority[status] ?? 0) >= (priority[current.status] ?? 0)) {
        await tx.emailLog.update({ where: { id: email.id }, data: {
          status,
          ...(status === "DELIVERED" ? { deliveredAt: new Date() } : {}),
          ...(["FAILED", "BOUNCED", "COMPLAINED"].includes(status) ? { failedAt: new Date(), errorMessage: `Provider reported ${status.toLowerCase()}.` } : {}),
        } });
      }
      return "processed" as const;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return "duplicate" as const;
    throw error;
  }
}
