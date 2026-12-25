import { describe, expect, it } from "vitest";
import { chartUnits, dashboardFilters, dashboardRange } from "./dashboard";

describe("dashboard ranges and chart scaling", () => {
  const now = new Date("2026-05-30T18:00:00Z");
  it("uses Yangon calendar dates for inclusive presets and custom validation", () => {
    expect(dashboardRange("7d", "", "", now)).toEqual({ from: "2026-05-25", to: "2026-05-31" });
    expect(dashboardRange("30d", "", "", now)).toEqual({ from: "2026-05-02", to: "2026-05-31" });
    expect(dashboardRange("3m", "", "", now)).toEqual({ from: "2026-02-28", to: "2026-05-31" });
    expect(dashboardRange("6m", "", "", now)).toEqual({ from: "2025-11-30", to: "2026-05-31" });
    expect(dashboardRange("year", "", "", now)).toEqual({ from: "2026-01-01", to: "2026-05-31" });
    expect(dashboardRange("all", "", "", now)).toEqual({ from: null, to: null });
    expect(dashboardRange("custom", "2026-01-01", "2026-01-31", now)).toEqual({ from: "2026-01-01", to: "2026-01-31" });
    expect(() => dashboardRange("custom", "2026-02-30", "2026-03-01", now)).toThrow();
    expect(() => dashboardRange("custom", "2026-03-01", "2026-01-01", now)).toThrow();
    expect(() => dashboardFilters({ currency: "XYZ" }, now)).toThrow();
  });

  it("scales arbitrarily large exact amounts without floating-point calculations", () => {
    expect(chartUnits(["100000000000000000000001", "50000000000000000000000", "0"], "MMK")).toEqual([10000, 4999, 0]);
    expect(chartUnits(["1.25", "2.50"], "USD")).toEqual([5000, 10000]);
    expect(chartUnits(["1.00", "2.00"], "MMK")).toEqual([5000, 10000]);
    expect(chartUnits(["0", "0"], "MMK")).toEqual([0, 0]);
    expect(() => chartUnits(["1.1"], "MMK")).toThrow("precision");
  });
});
