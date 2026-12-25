import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { testDatabaseUrl } from "../tests/support/test-database";

const result = spawnSync(
  process.execPath,
  [resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"],
  { env: { ...process.env, DATABASE_URL: testDatabaseUrl() }, stdio: "inherit" },
);
if (result.error) throw result.error;
if (result.status !== 0) process.exitCode = result.status ?? 1;
