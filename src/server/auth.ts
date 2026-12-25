import "server-only";

import { APIError, createAuthMiddleware } from "better-auth/api";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "@better-auth/prisma-adapter";
import { prisma } from "@/server/db";
import { hashPassword, loginSchema, verifyPassword } from "@/server/password";

const secret = process.env.BETTER_AUTH_SECRET;
const baseURL = process.env.BETTER_AUTH_URL;
if (!secret || secret.length < 32 || secret === "replace_with_a_separate_random_secret") {
  throw new Error("BETTER_AUTH_SECRET must be a separate random secret of at least 32 characters");
}
if (!baseURL) throw new Error("BETTER_AUTH_URL must be set");
const authURL = new URL(baseURL);
if (!["http:", "https:"].includes(authURL.protocol) || authURL.username || authURL.password || authURL.pathname !== "/" || authURL.search || authURL.hash) {
  throw new Error("BETTER_AUTH_URL must be an HTTP(S) origin without credentials or a path");
}

export function assertSecureTransport() {
  if (process.env.NODE_ENV === "production" && authURL.protocol !== "https:") {
    throw new Error("BETTER_AUTH_URL must use HTTPS in production");
  }
}

export const auth = betterAuth({
  appName: "MyFinance",
  secret,
  baseURL,
  database: prismaAdapter(prisma, { provider: "postgresql", transaction: true }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 15,
    maxPasswordLength: 128,
    password: { hash: hashPassword, verify: verifyPassword },
  },
  account: { modelName: "AuthAccount" },
  session: {
    modelName: "AuthSession",
    expiresIn: 12 * 60 * 60,
    disableSessionRefresh: true,
    cookieCache: { enabled: false },
  },
  verification: { modelName: "AuthVerification" },
  rateLimit: {
    enabled: true,
    storage: "database",
    modelName: "AuthRateLimit",
    customRules: { "/sign-in/email": { window: 15 * 60, max: 5 } },
  },
  advanced: {
    database: { generateId: "uuid" },
    ipAddress: { ipAddressHeaders: [] },
    useSecureCookies: process.env.NODE_ENV === "production",
    defaultCookieAttributes: { httpOnly: true, sameSite: "lax", path: "/" },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/sign-in/email" && !loginSchema.safeParse(ctx.body).success) {
        throw new APIError("BAD_REQUEST", { message: "Invalid credentials." });
      }
    }),
  },
});
