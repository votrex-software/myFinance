# MyFinance

A private, single-user personal debt ledger using Next.js,
TypeScript, Tailwind CSS, shadcn/ui, PostgreSQL 17, and Prisma 7.

## Local setup

Requirements: Node.js 20.19+, 22.12+ (within those major versions), or 24+;
npm; and Docker Compose.

1. Copy `.env.example` to `.env`. Generate two **different** secrets, for
   example by running `openssl rand -hex 32` twice. Set `POSTGRES_PASSWORD`
   and the passwords in both database URLs to the first value, and set
   `BETTER_AUTH_SECRET` to the second. Keep them private and never commit
   `.env`. Keep the database user, port, and URLs consistent if changing them.
   The test URL must point to the separate local `myfinance_test` database.
2. Start the database and apply migrations:

   ```bash
   npm install
   docker compose --env-file .env -f docker/compose.yaml up -d --wait
   npx prisma validate
   npx prisma generate
   npx prisma migrate dev
   ```

3. Run `npm run auth:provision` in an interactive terminal. Enter the owner's
   email and a password of 15–128 characters; password input is hidden. Public
   registration is disabled. If a single existing user has the same email
   and no credentials, provisioning attaches credentials without changing
   that user's profile. It refuses to overwrite existing credentials.
4. Run `npm run dev`, open http://localhost:3000, and sign in.

The authentication migration requires at most one existing user. If a
database has multiple users, it fails rather than deleting or merging data.
Back up and reconcile the records deliberately before applying it. For
deployed databases, use `npx prisma migrate deploy`, not `migrate dev`.

### Authentication and deployment

Passwords are hashed with Argon2id. Database-backed sessions expire after
12 hours without renewal and are revoked on logout. The session cookie is
HttpOnly and SameSite=Lax; it is Secure in production. Login accepts at most
five attempts per 15 minutes across the entire application, including
successful attempts. Forwarded IP headers are ignored, so repeated requests
from anyone can temporarily block the owner; wait for the limit to expire.

For production, set `BETTER_AUTH_URL` to the exact public HTTPS origin and
provide a separate, strong `BETTER_AUTH_SECRET` through secure deployment
configuration. Terminate TLS at a trusted ingress and prevent direct HTTP
access to the application, including through the internal network. The app
requires an HTTPS origin in production and sends HSTS and other security
headers. Protect database access and back up the database and secret securely.
There is no password-reset or recovery flow; provisioning will not replace
existing credentials.

Dashboard pages are checked on the server as well as at the request proxy.
Future API routes and Server Actions must also check the session and enforce
ownership server-side; never rely solely on UI or proxy checks.

### UI preview

The dashboard displays the signed-in owner's actual debt ledger, with empty
states when there is no data. Resize the browser to preview mobile navigation.
Use the theme button in the header to switch light and dark modes; the selection
is remembered in the browser. Reports and Settings are placeholders.

### Debt dashboard

Select one currency at a time; MMK is the default. No amounts are converted or
combined across currencies. Total receivable and payable are sums of original
principal for debts started in the selected period. Payments received and made
are sums of non-voided payments whose payment dates fall in the period.
Outstanding is original principal minus all non-voided payments, including
future-dated payments; overdue totals sum those outstanding balances for debts
due before today. Outstanding, overdue, and status are current snapshots across
all dates, not historical period-end balances. Archived debts are included.
Interest and fees are unsupported and therefore zero.

Dates use Asia/Yangon and ranges are inclusive. Seven- and thirty-day presets
include today. Three- and six-month presets subtract calendar months from today,
clamping to the last day when needed; this year starts January 1. All time has
no date bounds and includes future dates. Custom ranges require both dates.
Monthly charts use debt start and payment dates and show at most 24 months with
activity per page; exact amounts are available in their tables.

Activities use creation or last-update timestamps rather than transaction
dates. Upcoming due dates ignore the period filter. Each activity page shows
up to five entries per section. "Recently paid" lists currently paid debts by
the latest update of a valid payment; this is a proxy, not a recorded paid
timestamp. A debt's last update may be its creation or archive time.

### Accounts

The Accounts page creates and edits cash, bank, savings, credit-card, and
other accounts. Each has a supported ISO currency code (MMK by default) and a
signed opening balance; use a negative amount for an existing debt. MMK uses
whole kyat. Other currencies use their standard decimal precision as provided
by the runtime's currency data. Opening balances support up to 24 whole digits.

Balances are calculated exactly as opening balance plus income and incoming
transfers, minus expenses and outgoing transfers. Every non-voided transaction
is treated as posted, including future-dated transactions; recurring templates
do not affect balances until they become transactions. Transfers appear in both
accounts using each account's currency. There are no cross-currency totals.

Currency and opening balance can only be changed before any transaction or
recurring transaction references the account, including as a transfer
destination. Other account details remain editable. Archiving retains balances
and transaction history; archived accounts remain visible and are marked
Archived. Deleting an account permanently removes its opening balance if it
has no transaction, recurring-transaction, or transaction-revision references;
otherwise it archives the account. There is currently no restore option. Existing accounts receive type
Other and an opening balance of zero when the account migration is applied.

### Transactions

The Transactions page records income, expenses, and transfers. Amounts must
be positive and respect the account currency's decimal precision; MMK amounts
must be whole kyat. Income and expense categories are optional and must match
the transaction type. Dates are
calendar dates in Asia/Yangon; an existing timestamp is retained when its
calendar date is not changed.

Transfers require two different owned accounts and never count as income or
expenses. For different currencies, enter the number of destination units per
one source unit. The destination amount is calculated using exact decimal
arithmetic and rounded half-up to the destination currency's precision. Rates
allow up to 24 whole digits and 18 fractional digits; amounts allow up to 24
whole digits. A transfer is rejected if its converted amount rounds to zero
or exceeds that limit. No exchange rate is fetched automatically, and fees
are not included.

Edits retain the previous values in an immutable revision record. Deleting a
transaction means voiding it, not permanently removing it. Voiding
requires confirmation, keeps the transaction and revision history, and removes
its effects from account balances; voids cannot be undone. Concurrent edits
are rejected if the transaction has changed since the form was opened. New
transactions cannot reference archived accounts or categories; existing
archived references may be retained when editing.

Search covers descriptions and notes. Filters include date range, account,
and category; dates are inclusive. Results can be sorted by date and are
paginated. Voided records remain visible and are labeled. Existing
same-currency transfers are preserved by the migration with an exchange rate
of one; revisions begin with edits made after the migration. The migration
rejects pre-existing non-finite transaction amounts rather than changing them;
investigate such records and take a backup before resolving a migration error.

### Categories

Categories can be created, edited, and archived with a color and icon.
Archiving preserves history; archived categories remain visible but cannot be
selected for new transactions. Deleting an unreferenced category removes it
permanently; a referenced category is archived instead. There is no restore
option. A category type can change only while no transaction (including voids or earlier revisions),
budget, or recurring transaction references it.

The app initializes the requested income and expense defaults once per owner.
On migration or initial provisioning, existing categories with matching type
and case-insensitive names, including archived categories, are retained; only
missing defaults are added. The migration ignores surrounding spaces, while
initial provisioning ignores all surrounding whitespace. A legacy default
category padded with tabs or other non-space whitespace may therefore receive a
duplicate during migration; review such records without deleting their history.
Renamed or archived defaults are not recreated.
The migration backfills references from historical revision snapshots without
changing those snapshots and refuses malformed or dangling references instead
of discarding history. Back up the database before applying migrations.

Category spending is the all-time sum of non-voided expenses, including
future-dated transactions, shown separately for each currency. Income and
transfers are excluded. The category detail page links to filtered transaction
history, including voided entries.

### Contacts and debts

Contacts represent people or businesses. Search by name and filter by type;
contact details show associated debts. Deleting a contact with debt history
archives it instead. Archived contacts remain visible and cannot be selected
for new debts. Unreferenced contacts can be permanently deleted after confirmation.

Debts are receivables (money lent) or payables (money borrowed). Each uses a
positive original principal and an ISO currency, defaulting to MMK. MMK amounts
must be whole kyat. Original principal, currency, direction, and contact are
immutable after creation; review them carefully. Deleting a debt with no payment
or reminder history permanently removes the debt and its principal. A debt
with any payment or reminder history, including voided payments and cancelled
reminders, is archived instead. Archived debts remain in the ledger and its
filters. There is no restore option.

The Budgets page lists existing budgets and allows confirmed permanent deletion.
Budget creation and editing are not yet available.

This phase supports **no-interest debts only**; fixed interest, other interest
calculations, and fees are not supported. Debt entries and payments do not
change account balances or create income/expense transactions.

Record cash, bank transfer, mobile wallet, or other payments on the debt detail
page. Payments use the debt currency, must be positive, and cannot exceed its
remaining balance. Remaining balance is original principal minus non-voided
payments, calculated exactly by PostgreSQL; original principal never changes.
Future-dated payments count immediately. Progress is truncated to two decimal
places and is capped at 99.99% until the balance is zero.

Payment edits retain immutable prior snapshots. Deletion requires confirmation
and voids the payment rather than removing its history. Voided payments cannot
be edited or restored, and do not count toward the balance. Existing payments
can be corrected or voided on archived debts, but new payments cannot be added.
Filter a debt's payment history by inclusive date range and payment method;
filters do not change the summary.

A due date is optional and cannot precede the start date. A debt with a zero
balance is paid; otherwise it is overdue when its due date is before the
current calendar date in Asia/Yangon. Remaining debts are partially paid if
they have payments, and active otherwise, including future-starting debts.
Overdue partially paid debts display both states.

### Due dates and reminders

The Due dates page separates upcoming dates (after today), debts due today,
overdue debts, and outstanding debts with no due date. Paid debts are excluded;
archived debts remain visible. Calendar dates use Asia/Yangon.

Create reminders manually from a debt or the Reminders page. A due-date-based
reminder must be scheduled strictly before, exactly on, or strictly after the
due date according to its type. Custom reminders can use any valid date and do
not require a due date. New reminders cannot be created for paid or archived
debts; pending reminders for archived debts remain visible and can be completed
or cancelled, but cannot be edited.

Upcoming reminders include today; overdue reminders are pending reminders dated
before today. Deleting a reminder cancels it and retains its history. Completed
and cancelled reminders cannot be edited or deleted. Pending reminders may be
edited; earlier pending values are not separately audited. A debt cannot have
more than one non-cancelled reminder of the same type and date. Cancelling one
allows a replacement. Changes to a debt's due date cancel pending due-date-based
reminders, while custom reminders remain. Paying the balance in full cancels
all pending reminders. If a payment is later corrected or voided, cancelled
reminders are not restored automatically; schedule new ones if needed.

The notification center displays debt due dates and reminder states in the app.
There is no unread/read tracking or background scheduler in this phase: dates
are evaluated when pages are opened. No email, SMS, push, or external messages
are sent, and no notification provider or scheduler configuration is required.

PostgreSQL listens only on `127.0.0.1:55432` by default. Its named Docker
volume persists when the container stops. PostgreSQL's initialization
credentials only apply when the volume is first created; changing `.env` does
not change credentials in an existing database. Keep backups before changing
or removing the volume. Never run `docker compose down -v` on data you want
to retain.

Prisma loads `.env` through `prisma.config.ts`. Regenerate the ignored Prisma
client with `npx prisma generate` after schema changes or a fresh checkout.
Use `prisma migrate dev` only on development databases; do not reset an existing
database to resolve migration drift without reviewing the consequences.

## Validation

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
database transaction, so the test database role must own those tables. The
migration test uses a temporary schema and rolls it back. Do not run the suites
concurrently.

## Current scope

The schema defaults to MMK and `Asia/Yangon`. Monetary values are PostgreSQL
Decimal; MMK amounts must be whole kyat. Transfers are single records between
different owned accounts and cannot have a category.
Budget date ranges are inclusive. Account and category deletion is restricted
when referenced; archive fields are provided instead.

Interest, fees, standalone financial reports, and recurrence scheduling are
not implemented. Future operations must
validate input and ownership server-side, prevent new activity on archived
accounts, preserve history, use decimal arithmetic, and handle dates in the
configured timezone.
