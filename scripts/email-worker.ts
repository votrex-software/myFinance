import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { processOneEmail } from "../src/server/email-worker";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL must be set.");
if (process.env.EMAIL_ENABLED && !["true", "false"].includes(process.env.EMAIL_ENABLED)) {
  throw new Error("EMAIL_ENABLED must be true or false.");
}
if (process.env.EMAIL_ENABLED === "true" && (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM || !process.env.RESEND_WEBHOOK_SECRET)) {
  throw new Error("Email delivery is enabled but the Resend configuration is incomplete.");
}
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
console.log("Payment email worker started.");
let stopping = false;
process.on("SIGTERM", () => { stopping = true; });
process.on("SIGINT", () => { stopping = true; });
async function run() {
  try {
    while (!stopping) {
      try {
        if (await processOneEmail(prisma)) continue;
      } catch {
        console.error("Email worker encountered an error; it will retry.");
      }
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  } finally {
    await prisma.$disconnect();
  }
}
run().catch(() => {
  console.error("Payment email worker failed.");
  process.exitCode = 1;
});
