import "dotenv/config";

import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { ProvisionError, provisionOwner } from "../src/server/provision-owner";

async function prompt(question: string, hidden = false): Promise<string> {
  const output = hidden ? new Writable({ write(_chunk, _encoding, callback) { callback(); } }) : process.stdout;
  const reader = createInterface({ input: process.stdin, output, terminal: true });
  try {
    if (hidden) process.stdout.write(question);
    const answer = await reader.question(hidden ? "" : question);
    if (hidden) process.stdout.write("\n");
    return answer;
  } finally {
    reader.close();
  }
}

async function main() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new ProvisionError("Provisioning requires an interactive terminal.");
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new ProvisionError("DATABASE_URL must be set.");

  const email = await prompt("Owner email: ");
  const password = await prompt("Password (15–128 characters): ", true);
  const confirmation = await prompt("Confirm password: ", true);
  if (password !== confirmation) throw new ProvisionError("Passwords do not match.");

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    await provisionOwner(prisma, email, password);
    console.log("Owner credentials provisioned.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof ProvisionError ? error.message : "Provisioning failed. Check database connectivity and configuration.");
  process.exitCode = 1;
});
