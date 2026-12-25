import { prisma } from "@/server/db";
import { processResendWebhook, verifyResendWebhook } from "@/server/email-webhook";

export async function POST(request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return new Response("Webhook not configured", { status: 503 });
  const id = request.headers.get("svix-id");
  const timestamp = request.headers.get("svix-timestamp");
  const signature = request.headers.get("svix-signature");
  if (!id || id.length > 200 || !timestamp || !signature) return new Response("Invalid webhook", { status: 400 });
  const length = Number(request.headers.get("content-length") ?? 0);
  if (!Number.isFinite(length) || length > 65536) return new Response("Payload too large", { status: 413 });
  const reader = request.body?.getReader();
  if (!reader) return new Response("Invalid webhook", { status: 400 });
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.length;
    if (size > 65536) {
      await reader.cancel();
      return new Response("Payload too large", { status: 413 });
    }
    chunks.push(chunk.value);
  }
  const body = new TextDecoder().decode(Buffer.concat(chunks));
  let event: unknown;
  try { event = verifyResendWebhook(body, { id, timestamp, signature }, secret); } catch { return new Response("Invalid webhook", { status: 400 }); }
  try {
    const result = await processResendWebhook(prisma, id, event);
    if (result === "invalid") return new Response("Invalid webhook", { status: 400 });
    if (result === "unmatched") return new Response("Retry later", { status: 503 });
    return new Response(null, { status: 204 });
  } catch {
    console.error("Email webhook processing failed.");
    return new Response("Retry later", { status: 503 });
  }
}
