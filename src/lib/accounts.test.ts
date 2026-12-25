import { describe, expect, it } from "vitest";
import { accountSchema, formatAccountAmount } from "./accounts";

const valid = { name: "Wallet", type: "CASH", currency: "MMK", openingBalance: "0" };

describe("account validation and formatting", () => {
  it("accepts signed balances and currency-specific precision", () => {
    expect(accountSchema.safeParse({ ...valid, openingBalance: "-1000" }).success).toBe(true);
    expect(accountSchema.safeParse({ ...valid, currency: "USD", openingBalance: "-12.34" }).success).toBe(true);
    expect(accountSchema.safeParse({ ...valid, currency: "KWD", openingBalance: "1.234" }).success).toBe(true);
  });

  it.each([
    { ...valid, openingBalance: "1.5" },
    { ...valid, currency: "USD", openingBalance: "1.234" },
    { ...valid, currency: "JPY", openingBalance: "0.1" },
    { ...valid, currency: "XYZ" },
    { ...valid, openingBalance: "NaN" },
    { ...valid, openingBalance: "1e9" },
    { ...valid, openingBalance: "1000000000000000000000000" },
    { ...valid, name: "   " },
  ])("rejects invalid account input %#", (input) => {
    expect(accountSchema.safeParse(input).success).toBe(false);
  });

  it("formats large amounts without converting them to floating point", () => {
    expect(formatAccountAmount("-123456789012345678901234", "MMK")).toBe("-123,456,789,012,345,678,901,234 MMK");
    expect(formatAccountAmount("12345678901234567890.1", "USD")).toBe("12,345,678,901,234,567,890.10 USD");
    expect(formatAccountAmount("1.2345", "USD")).toBe("1.2345 USD");
  });
});
