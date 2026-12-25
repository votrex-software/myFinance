import { NextResponse, type NextRequest } from "next/server";
import { connection } from "next/server";
import { assertSecureTransport, auth } from "@/server/auth";
import { prisma } from "@/server/db";
import { exportUserData, SettingsError } from "@/server/settings";
import { validateSessionActivity } from "@/server/sessions";

const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(request: NextRequest) {
  await connection();
  assertSecureTransport();
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || !(await validateSessionActivity(prisma, session))) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401, headers: privateHeaders });
  }
  try {
    const data = await exportUserData(prisma, session.user.id);
    const filename = `myfinance-data-export-${data.exportedAt.slice(0, 10)}.json`;
    return new NextResponse(JSON.stringify(data, null, 2), {
      headers: {
        ...privateHeaders,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    if (error instanceof SettingsError) return NextResponse.json({ error: error.message }, { status: 400, headers: privateHeaders });
    console.error("Data export failed.");
    return NextResponse.json({ error: "Unable to generate the data export. Please try again." }, { status: 500, headers: privateHeaders });
  }
}
