import { NextResponse, type NextRequest } from "next/server";
import { assertSecureTransport, auth } from "@/server/auth";

export async function proxy(request: NextRequest) {
  assertSecureTransport();
  const path = request.nextUrl.pathname;
  if (path === "/login" || path === "/api/health" || path === "/api/webhooks/resend" || path === "/api/auth" || path.startsWith("/api/auth/")) {
    return NextResponse.next();
  }

  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    if (path === "/api" || path.startsWith("/api/")) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
