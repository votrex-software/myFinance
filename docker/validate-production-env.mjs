function invalid(message) {
  console.error(`Invalid production configuration: ${message}`);
  process.exitCode = 1;
}

const database = process.env.DATABASE_URL;
const secret = process.env.BETTER_AUTH_SECRET;
const origin = process.env.BETTER_AUTH_URL;

if (process.env.NODE_ENV !== "production") {
  invalid("NODE_ENV must be production.");
}
let databaseUrl;
try {
  databaseUrl = new URL(database ?? "");
} catch {
  invalid("DATABASE_URL must be a PostgreSQL connection URL.");
}
let databasePassword;
try {
  databasePassword = databaseUrl ? decodeURIComponent(databaseUrl.password) : undefined;
} catch {
  invalid("DATABASE_URL contains invalid URL encoding.");
}
if (databaseUrl && (!["postgres:", "postgresql:"].includes(databaseUrl.protocol)
  || !databaseUrl.hostname || !databaseUrl.username || !databaseUrl.password
  || !databaseUrl.pathname || databaseUrl.pathname === "/" || databasePassword?.includes("replace_with_"))) {
  invalid("DATABASE_URL must include a database, user, and non-placeholder password.");
}
if (!secret || secret.length < 32 || secret.includes("replace_with_")
  || (databasePassword && secret === databasePassword)) {
  invalid("BETTER_AUTH_SECRET must be a separate non-placeholder secret of at least 32 characters.");
}
try {
  const url = new URL(origin ?? "");
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash
    || url.hostname === "finance.example.com") {
    invalid("BETTER_AUTH_URL must be the exact production HTTPS origin.");
  }
} catch {
  invalid("BETTER_AUTH_URL must be the exact production HTTPS origin.");
}
if (process.env.TZ !== "Asia/Yangon") {
  invalid("TZ must be Asia/Yangon to match the application's calendar rules.");
}
if (process.env.EMAIL_ENABLED && !["true", "false"].includes(process.env.EMAIL_ENABLED)) {
  invalid("EMAIL_ENABLED must be true or false.");
}
if (process.env.EMAIL_ENABLED === "true" && (!process.env.EMAIL_FROM || !process.env.RESEND_WEBHOOK_SECRET)) {
  invalid("EMAIL_FROM and RESEND_WEBHOOK_SECRET are required when payment email is enabled.");
}
