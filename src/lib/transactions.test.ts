import { describe, expect, it } from "vitest";
import { validDate, validMoney, validRate, yangonDate, yangonDateBoundary } from "./transactions";

describe("transaction validation", () => {
  it("uses whole kyat and currency-specific precision without floating-point parsing", () => {
    expect(validMoney("123456789012345678901234", "MMK")).toBe(true);
    expect(validMoney("1.0", "MMK")).toBe(false);
    expect(validMoney("0.01", "USD")).toBe(true);
    expect(validMoney("0.001", "USD")).toBe(false);
    expect(validMoney("0", "USD")).toBe(false);
    expect(validMoney("1e3", "USD")).toBe(false);
    expect(validRate("0.000000000000000001")).toBe(true);
    expect(validRate("0")).toBe(false);
    expect(validRate("1e2")).toBe(false);
  });

  it("converts inclusive Yangon calendar dates to precise boundaries", () => {
    expect(validDate("2026-02-29")).toBe(false);
    expect(validDate("2024-02-29")).toBe(true);
    const start = yangonDateBoundary("2026-01-01");
    const end = yangonDateBoundary("2026-01-01", true);
    expect(start.toISOString()).toBe("2025-12-31T17:30:00.000Z");
    expect(end.toISOString()).toBe("2026-01-01T17:30:00.000Z");
    expect(yangonDate(new Date("2025-12-31T20:00:00Z"))).toBe("2026-01-01");
  });
});
