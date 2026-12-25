import { describe, expect, it } from "vitest";
import { formatMMK } from "./currency";

describe("formatMMK", () => {
  it("formats whole kyat with a currency label", () => {
    expect(formatMMK(BigInt("1500000"))).toBe("1,500,000 MMK");
    expect(formatMMK(BigInt("0"))).toBe("0 MMK");
  });

  it("preserves integer precision outside JavaScript's safe-number range", () => {
    expect(formatMMK(BigInt("9007199254740993"))).toBe("9,007,199,254,740,993 MMK");
    expect(formatMMK(BigInt("-1500000"))).toBe("-1,500,000 MMK");
  });
});
