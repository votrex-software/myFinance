import { describe, expect, it } from "vitest";
import { csvCell, reportCsv, reportDocument } from "./report-document";
import { reportFilterSchema } from "./reports";
import type { ReportSummary } from "../server/reports";

const summary: ReportSummary = {
  lent: "100", borrowed: "0", receivableOutstanding: "70", payableOutstanding: "0",
  received: "30", made: "0", paidCount: "0", overdueCount: "1",
  receivableOverdue: "70", payableOverdue: "0", invalidCount: "0",
};

describe("report filters and CSV", () => {
  it("rejects malformed, reversed, unsupported, or repeated filters", () => {
    expect(reportFilterSchema.safeParse({ from: "2026-02-30" }).success).toBe(false);
    expect(reportFilterSchema.safeParse({ from: "2026-05-02", to: "2026-05-01" }).success).toBe(false);
    expect(reportFilterSchema.safeParse({ currency: "XXX" }).success).toBe(false);
    expect(reportFilterSchema.safeParse({ type: ["PAYABLE", "RECEIVABLE"] }).success).toBe(false);
    expect(reportFilterSchema.safeParse({ contact: "not-a-uuid" }).success).toBe(false);
  });

  it("escapes quotes and newlines and neutralizes spreadsheet formulas after whitespace and controls", () => {
    expect(csvCell('Hello, "world"\nnext')).toBe('"Hello, ""world""\nnext"');
    for (const value of ["=1+1", " \t+SUM(A1)", "\r-1", "\u200b@malicious", "  \ttext", "＝1+1"]) {
      expect(csvCell(value)).toBe(`"'${value}"`);
    }
    expect(csvCell("မြန်မာ")).toBe('"မြန်မာ"');
    const csv = reportCsv(reportDocument({ kind: "summary", rows: [] }, summary, "MMK"));
    expect(csv.startsWith('\ufeff"Metric","Value"\r\n')).toBe(true);
    expect(csv).toContain('"Total receivables (period principal)","100 MMK"\r\n');
  });
});
