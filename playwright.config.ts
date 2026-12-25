import { defineConfig, devices } from "@playwright/test";
import { testDatabaseUrl } from "./tests/support/test-database";

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.e2e.ts",
  globalSetup: "./tests/support/global-setup.ts",
  workers: 1,
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://127.0.0.1:33181",
  },
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1 --port 33181",
    url: "http://127.0.0.1:33181",
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...process.env,
      DATABASE_URL: testDatabaseUrl(),
      BETTER_AUTH_URL: "http://127.0.0.1:33181",
      EMAIL_ENABLED: "false",
      RESEND_API_KEY: "",
    },
  },
});
