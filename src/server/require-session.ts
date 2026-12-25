import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { assertSecureTransport, auth } from "@/server/auth";
import { prisma } from "@/server/db";
import { validateSessionActivity } from "@/server/sessions";

export async function requireSession() {
  await connection();
  assertSecureTransport();
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  if (!(await validateSessionActivity(prisma, session))) redirect("/login");
  return session;
}
