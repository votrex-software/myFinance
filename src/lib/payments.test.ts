import { describe, expect, it } from "vitest";
import { paymentSchema, transactionIdRequired } from "./payments";

const valid = {
  amount: "10",
  paymentDate: "2026-01-01",
  paymentMethod: "CASH" as const,
  transactionId: "",
  referenceNumber: "",
  notes: "",
};

describe("payment validation", () => {
  it("requires a transaction ID for bank transfers and mobile wallets only", () => {
    expect(transactionIdRequired("BANK_TRANSFER")).toBe(true);
    expect(transactionIdRequired("MOBILE_WALLET")).toBe(true);
    expect(transactionIdRequired("CASH")).toBe(false);
    expect(transactionIdRequired("OTHER")).toBe(false);
    expect(paymentSchema.safeParse(valid).success).toBe(true);
    expect(paymentSchema.safeParse({ ...valid, paymentMethod: "OTHER" }).success).toBe(true);
    for (const paymentMethod of ["BANK_TRANSFER", "MOBILE_WALLET"] as const) {
      expect(paymentSchema.safeParse({ ...valid, paymentMethod, transactionId: "" }).success).toBe(false);
      expect(paymentSchema.safeParse({ ...valid, paymentMethod, transactionId: "   " }).success).toBe(false);
      expect(paymentSchema.safeParse({ ...valid, paymentMethod, transactionId: "TXN-123" }).success).toBe(true);
    }
  });

  it("trims transaction IDs and enforces the 200-character limit", () => {
    const parsed = paymentSchema.safeParse({ ...valid, paymentMethod: "BANK_TRANSFER", transactionId: "  TXN-001  " });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.transactionId).toBe("TXN-001");
    expect(paymentSchema.safeParse({ ...valid, paymentMethod: "MOBILE_WALLET", transactionId: "x".repeat(201) }).success).toBe(false);
    expect(paymentSchema.safeParse({ ...valid, transactionId: "x".repeat(200) }).success).toBe(true);
  });
});
