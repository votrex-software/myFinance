import { describe, expect, it } from "vitest";
import { budgetProgress, budgetSchema, defaultBudgetEndDate } from "./budgets";

const valid = {
  categoryId: "550e8400-e29b-41d4-a716-446655440000",
  amount: "1000",
  currency: "MMK",
  startDate: "2026-01-01",
  endDate: "2026-01-31",
};

describe("budget validation and progress", () => {
  it("validates category, currency precision, positive amount, and date order", () => {
    expect(budgetSchema.safeParse(valid).success).toBe(true);
    expect(budgetSchema.safeParse({ ...valid, currency: "USD", amount: "1.25" }).success).toBe(true);
    for (const input of [
      { ...valid, categoryId: "" },
      { ...valid, categoryId: "not-a-uuid" },
      { ...valid, amount: "0" },
      { ...valid, amount: "-10" },
      { ...valid, amount: "1.5" },
      { ...valid, currency: "XYZ" },
      { ...valid, startDate: "2026-02-30" },
      { ...valid, endDate: "2025-12-31" },
      { ...valid, currency: "USD", amount: "1.234" },
      { ...valid, amount: "1000000000000000000000000" },
    ]) {
      expect(budgetSchema.safeParse(input).success).toBe(false);
    }
  });

  it("defaults the end date to the last day of the start month", () => {
    expect(defaultBudgetEndDate("2026-01-15")).toBe("2026-01-31");
    expect(defaultBudgetEndDate("2024-02-10")).toBe("2024-02-29");
    expect(defaultBudgetEndDate("2026-12-01")).toBe("2026-12-31");
  });

  it("computes truncated percentages and remaining amounts without floating point", () => {
    expect(budgetProgress("333", "1000")).toEqual({ over: false, percent: "33.30", remaining: "667" });
    expect(budgetProgress("1", "3")).toEqual({ over: false, percent: "33.33", remaining: "2" });
    expect(budgetProgress("0.75", "2")).toEqual({ over: false, percent: "37.50", remaining: "1.25" });
    expect(budgetProgress("1500", "1000")).toEqual({ over: true, percent: "150.00", remaining: "-500" });
    expect(budgetProgress("100000000000000000000001", "100000000000000000000000")).toMatchObject({
      over: true,
      percent: "100.00",
      remaining: "-1",
    });
    expect(() => budgetProgress("1", "0")).toThrow("positive");
  });
});
