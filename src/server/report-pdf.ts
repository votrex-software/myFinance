import path from "node:path";
import { readFileSync } from "node:fs";
import * as fontkit from "fontkit";
import PDFDocument from "pdfkit";
import type { ReportDocument } from "../lib/report-document";
import { reportFilterDescription, type ReportFilters } from "../lib/reports";

const fontPath = path.join(process.cwd(), "src/assets/fonts/NotoSansMyanmar.ttf");
const font = fontkit.create(readFileSync(fontPath));
if (!font || !("hasGlyphForCodePoint" in font)) throw new Error("The report font is not a single font.");

export class UnsupportedReportTextError extends Error {}

function assertSupported(texts: string[]) {
  for (const text of texts) {
    for (const character of text) {
      if (character === "\n" || character === "\r") continue;
      const codePoint = character.codePointAt(0);
      if (codePoint === undefined || !font || !("hasGlyphForCodePoint" in font) || !font.hasGlyphForCodePoint(codePoint)) {
        throw new UnsupportedReportTextError("The PDF contains characters not supported by the Myanmar and Latin report font. Use CSV instead.");
      }
    }
  }
}

export async function reportPdf(report: ReportDocument, filters: ReportFilters, generatedAt = new Date(), contactName?: string) {
  const filterLines = reportFilterDescription(filters, contactName);
  const generated = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Yangon" }).format(generatedAt);
  const texts = [report.title, ...filterLines, ...report.metrics.flat(), ...report.headers, ...report.rows.flat()];
  assertSupported(texts);
  const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 36, bufferPages: true, info: { Title: report.title, Creator: "MyFinance" } });
  const chunks: Buffer[] = [];
  const completed = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  doc.font(fontPath).fontSize(18).text(report.title);
  doc.moveDown(0.3).fontSize(9).text(`Generated: ${generated} (Asia/Yangon)`);
  doc.text(filterLines.join("   |   "));
  doc.moveDown(0.5).text("Period totals use debt start and payment dates. Balances and statuses are current across all dates.");
  if (report.title !== "Debt summary") {
    doc.moveDown(0.5).fontSize(11).text("Summary metrics");
    doc.fontSize(8).table({
      columnStyles: ["*", "*", "*", "*"],
      defaultStyle: { padding: 3 },
      data: Array.from({ length: 5 }, (_, i) => [...report.metrics[i * 2], ...report.metrics[i * 2 + 1]]),
    });
  }
  doc.moveDown(0.6).fontSize(11).text("Report data");
  doc.fontSize(8);
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const columnWidth = width / report.headers.length;
  const maxCellHeight = doc.page.height - doc.page.margins.top - doc.page.margins.bottom - 45;
  for (const cell of [...report.headers, ...report.rows.flat()]) {
    if (doc.heightOfString(cell, { width: Math.max(columnWidth - 8, 1) }) > maxCellHeight) {
      doc.end();
      await completed;
      throw new UnsupportedReportTextError("A report cell is too long to fit on a PDF page. Use CSV instead.");
    }
  }
  const options: PDFKit.Mixins.TableOptionsWithData & { headerRows: number } = {
    headerRows: 1,
    maxWidth: width,
    columnStyles: report.headers.map(() => "*"),
    defaultStyle: { padding: 3 },
    data: [
      report.headers.map((text) => ({ text, type: "TH" as const, backgroundColor: "#e5e7eb" })),
      ...(report.rows.length ? report.rows : [[{ text: "No matching records.", colSpan: report.headers.length }]]),
    ],
  };
  doc.table(options);
  const pages = doc.bufferedPageRange();
  for (let index = 0; index < pages.count; index++) {
    doc.switchToPage(pages.start + index);
    const bottomMargin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.fontSize(8).text(`Page ${index + 1} of ${pages.count}`, 36, doc.page.height - 25, { width, align: "right", lineBreak: false });
    doc.page.margins.bottom = bottomMargin;
  }
  doc.end();
  return completed;
}
