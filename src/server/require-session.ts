import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { assertSecureTransport, auth } from "@/server/auth";

export async function requireSession() {
  await connection();
  assertSecureTransport();
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return session;
}
