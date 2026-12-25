import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";
import { reportFilterSchema } from "../lib/reports";
import { reportPdf, UnsupportedReportTextError } from "./report-pdf";

const filters = reportFilterSchema.parse({});
const metrics: [string, string][] = Array.from({ length: 10 }, (_, index) => [`Metric ${index}`, `${index} MMK`]);

describe("PDF reports", () => {
  it("embeds and shapes Myanmar and Latin text, includes filters and page numbers", async () => {
    const report = { title: "Test report", headers: ["Contact", "Amount"], rows: [["မြန်မာစာ Latin", "1,500,000 MMK"], ...Array.from({ length: 80 }, (_, i) => [`Person ${i}`, "1 MMK"])], metrics };
    const bytes = await reportPdf(report, filters, new Date("2026-07-01T00:00:00Z"));
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    const pdf = await getDocument({ data: new Uint8Array(bytes), disableFontFace: true, useSystemFonts: true }).promise;
    expect(pdf.numPages).toBeGreaterThan(1);
    const first = await (await pdf.getPage(1)).getTextContent();
    const text = first.items.map((item) => "str" in item ? item.str : "").join(" ");
    expect(text).toContain("Test report");
    expect(text).toContain("1,500,000 MMK");
    expect(text).toContain("Currency: MMK");
    expect(text).toContain("န်မာစာ");
    expect(text).toContain("Page 1 of");
    const second = await (await pdf.getPage(2)).getTextContent();
    expect(second.items.map((item) => "str" in item ? item.str : "").join(" ")).toContain("Contact");
    const last = await (await pdf.getPage(pdf.numPages)).getTextContent();
    const lastText = last.items.map((item) => "str" in item ? item.str : "").join(" ");
    expect(lastText).toContain(`Page ${pdf.numPages} of ${pdf.numPages}`);
    expect(lastText).toContain("Person 79");
  });

  it("rejects unsupported characters instead of emitting missing glyphs", async () => {
    await expect(reportPdf({ title: "Report", headers: ["Contact"], rows: [["Alice 😀"]], metrics }, filters)).rejects.toBeInstanceOf(UnsupportedReportTextError);
  });
});
