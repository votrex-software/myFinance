import { describe, expect, it } from "vitest";
import { debtCreateSchema, debtStatus } from "./debts";

const base = {
  contactId: "550e8400-e29b-41d4-a716-446655440000", debtType: "RECEIVABLE",
  title: "Loan", principalAmount: "1000", currency: "MMK", startDate: "2026-01-01", dueDate: "", notes: "",
};

describe("debt validation and status", () => {
  it("accepts both directions and enforces currency precision and positive principal", () => {
    expect(debtCreateSchema.safeParse(base).success).toBe(true);
    expect(debtCreateSchema.safeParse({ ...base, debtType: "PAYABLE", currency: "USD", principalAmount: "1.25" }).success).toBe(true);
    for (const principalAmount of ["0", "-1", "1.5", "NaN", "1000000000000000000000000"]) {
      expect(debtCreateSchema.safeParse({ ...base, principalAmount }).success).toBe(false);
    }
    expect(debtCreateSchema.safeParse({ ...base, currency: "USD", principalAmount: "1.001" }).success).toBe(false);
    expect(debtCreateSchema.safeParse({ ...base, currency: "XYZ" }).success).toBe(false);
    expect(debtCreateSchema.safeParse({ ...base, interestType: "FIXED", interestRate: "5" }).success).toBe(false);
  });

  it("validates optional due dates and derives overdue using the Yangon calendar", () => {
    expect(debtCreateSchema.safeParse({ ...base, dueDate: "2025-12-31" }).success).toBe(false);
    const now = new Date("2026-01-01T18:00:00Z");
    expect(debtStatus(null, false, false, now)).toBe("ACTIVE");
    expect(debtStatus(new Date("2026-01-02T00:00:00Z"), false, false, now)).toBe("ACTIVE");
    expect(debtStatus(new Date("2026-01-01T00:00:00Z"), false, false, now)).toBe("OVERDUE");
    expect(debtStatus(null, true, false, now)).toBe("PARTIALLY_PAID");
    expect(debtStatus(new Date("2026-01-01T00:00:00Z"), true, false, now)).toBe("OVERDUE");
    expect(debtStatus(new Date("2026-01-01T00:00:00Z"), true, true, now)).toBe("PAID");
  });
});
