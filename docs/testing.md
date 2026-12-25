# Validation

Tests require a separate, disposable PostgreSQL service. Its data is kept in
tmpfs and is lost when the service is recreated. Do not point
`TEST_DATABASE_URL` at application or production data. The test database must
be empty before browser tests; run the two test suites sequentially because
they share it.

```bash
docker compose --env-file .env -f docker/compose.yaml --profile test up -d --wait db-test
npm run db:test:migrate
npx prisma validate
npx prisma generate
npm run test
npx playwright install chromium
npm run test:e2e
npm run lint
npx tsc --noEmit
npm run build
```

The suites create and remove test-only records in the disposable database.
Cleanup temporarily disables the reminder, revision, debt, and payment guards inside a
database transaction, so the test database role must own those tables. Owner
settings and receipt records cascade when the test owner/payment is removed.
The application enforces a single owner slot; isolation tests clean up the first
owner before creating the next. The
migration test uses a temporary schema and rolls it back. Do not run the suites
concurrently.
