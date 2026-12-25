import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyResendWebhook } from "./email-webhook";

describe("Resend webhook verification", () => {
  it("accepts a signed raw payload and rejects changed or invalid signatures", () => {
    const key = Buffer.alloc(32, 7);
    const secret = `whsec_${key.toString("base64")}`;
    const payload = JSON.stringify({ type: "email.delivered", data: { email_id: "synthetic" } });
    const id = "test-event";
    const timestamp = String(Math.floor(Date.now() / 1000));
    const digest = createHmac("sha256", key).update(`${id}.${timestamp}.${payload}`).digest("base64");
    const headers = { id, timestamp, signature: `v1,${digest}` };
    expect(verifyResendWebhook(payload, headers, secret)).toMatchObject({ type: "email.delivered" });
    expect(() => verifyResendWebhook(`${payload} `, headers, secret)).toThrow();
    expect(() => verifyResendWebhook(payload, { ...headers, signature: "v1,invalid" }, secret)).toThrow();
  });
});
