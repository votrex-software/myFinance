import "dotenv/config";

export function testDatabaseUrl(): string {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) throw new Error("TEST_DATABASE_URL must point to the disposable test database.");

  const test = new URL(connectionString);
  const main = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : undefined;
  const loopback = ["localhost", "127.0.0.1", "[::1]"];
  if (!loopback.includes(test.hostname) || test.pathname !== "/myfinance_test" || test.searchParams.get("schema") !== "public") {
    throw new Error("TEST_DATABASE_URL must target the local myfinance_test database and public schema.");
  }
  if (main && loopback.includes(main.hostname) && main.port === test.port && main.pathname === test.pathname) {
    throw new Error("The test database must not be the application database.");
  }
  return connectionString;
}
