import { NextResponse, type NextRequest } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { reportCsv, reportDocument, type ReportDataset } from "@/lib/report-document";
import { csvRowLimit, pdfRowLimit, reportFilterSchema, reportKindSchema, type ReportFilters, type ReportKind } from "@/lib/reports";
import { assertSecureTransport, auth } from "@/server/auth";
import { prisma } from "@/server/db";
import { reportContacts, reportDebts, reportPayments, reportSummary } from "@/server/reports";
import { reportPdf, UnsupportedReportTextError } from "@/server/report-pdf";
import { validateSessionActivity } from "@/server/sessions";

const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

function error(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: privateHeaders });
}

async function dataset(tx: Prisma.TransactionClient, userId: string, kind: ReportKind, filters: ReportFilters, limit: number, now: Date): Promise<ReportDataset> {
  if (kind === "summary") return { kind, rows: [] };
  if (kind === "contacts") return { kind, rows: await reportContacts(tx, userId, filters, limit, 0, now) };
  if (kind === "payments") return { kind, rows: await reportPayments(tx, userId, filters, limit, 0, now) };
  return { kind, rows: await reportDebts(tx, userId, filters, limit, 0, kind === "overdue", now) };
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ kind: string; format: string }> }) {
  assertSecureTransport();
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || !(await validateSessionActivity(prisma, session))) return error("Authentication required.", 401);
  const { kind: rawKind, format } = await params;
  const kind = reportKindSchema.safeParse(rawKind);
  if (!kind.success || !["csv", "pdf"].includes(format)) return error("Unsupported report or export format.", 404);
  const search = request.nextUrl.searchParams;
  if ([...new Set(search.keys())].some((key) => search.getAll(key).length !== 1)) return error("Invalid report filters.", 400);
  const parsed = reportFilterSchema.safeParse(Object.fromEntries(search));
  if (!parsed.success) return error("Invalid report filters.", 400);
  const filters = parsed.data;
  const limit = format === "pdf" ? pdfRowLimit : csvRowLimit;
  try {
    const now = new Date();
    const data = await prisma.$transaction(async (tx) => {
      const summary = await reportSummary(tx, session.user.id, filters, now);
      const report = await dataset(tx, session.user.id, kind.data, filters, limit + 1, now);
      const contact = filters.contact ? await tx.contact.findFirst({ where: { id: filters.contact, userId: session.user.id }, select: { name: true } }) : null;
      return { summary, report, contactName: contact?.name };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    if (data.report.rows.length > limit) return error(`This export exceeds ${limit} rows. Narrow the filters and try again.`, 413);
    const document = reportDocument(data.report, data.summary, filters.currency);
    const content = format === "csv" ? reportCsv(document) : await reportPdf(document, filters, now, data.contactName);
    return new NextResponse(typeof content === "string" ? content : new Uint8Array(content), {
      headers: {
        ...privateHeaders,
        "Content-Type": format === "csv" ? "text/csv; charset=utf-8" : "application/pdf",
        "Content-Disposition": `attachment; filename="myfinance-${kind.data}.${format}"`,
      },
    });
  } catch (cause) {
    if (cause instanceof UnsupportedReportTextError) return error(cause.message, 422);
    console.error("Report export failed.");
    return error("Unable to generate the report. Please try again.", 500);
  }
}
