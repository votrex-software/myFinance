# Features

## UI preview

The dashboard displays the signed-in owner's actual debt ledger, with empty
states when there is no data. Resize the browser to preview mobile navigation.
Use the theme button in the header to switch light and dark modes; the selection
is saved to your settings and also remembered in the browser. The Settings
section is available at `/settings`.

## Debt dashboard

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

## Reports and exports

The Reports page provides a debt summary, contact-wise balances, payment
history, overdue debts, and a debt list. Select one supported currency at a
time; MMK is the default and currencies are never combined. Date bounds are
inclusive calendar dates in Asia/Yangon and may be left open. Debt principal
totals use the debt start date; repayment totals and payment history use the
payment date. Outstanding balances, statuses, the debt list, and overdue
results are **current snapshots across all dates**, not balances as of the
selected end date. A contact's outstanding debt count includes overdue debts;
its paid count includes currently fully paid debts. Receivable and payable
balances are shown separately.

Contact, debt type, current status, payment method, and currency filters apply
to both the page and its exports. Selecting a payment method limits debts to
those with at least one non-voided payment of that method within the date
range; payment totals and payment history include only those matching payments.
The selected debts' outstanding balances still subtract **all** non-voided
payments. Archived contacts and debts are included. Unreferenced contacts
appear when no debt type, status, or payment-method filter is selected. Future
payments count immediately toward current balances. Interest and fees are not
supported. Report reads use a repeatable-read database snapshot.

Download CSV or PDF from each section. CSV uses UTF-8 with a BOM, quotes
fields, and prefixes potentially dangerous spreadsheet-formula text with an
apostrophe. Keep exported files private: downloaded files are not encrypted
by the application. Each table is paginated in the UI. An export includes
all matching rows regardless of the visible page, up to 5,000 rows for CSV or
300 rows for PDF. Larger exports are rejected explicitly; narrow the filters.
The debt summary is aggregated across all matching records and is not subject
to these row limits.

PDFs embed [Noto Sans Myanmar](https://github.com/google/fonts/tree/main/ofl/notosansmyanmar)
under its [OFL license](../src/assets/fonts/OFL.txt), supporting Myanmar and Latin
characters. Unsupported characters or a cell too long for a page
cause an explicit error; use CSV for those records. PDF viewers may reorder
Myanmar combining marks during text extraction or copy/paste even when the
visual rendering is correct; use CSV when exact Unicode text is needed. The
font and its license must remain available at `src/assets/fonts/` on the server.
PDF generation has no external notification or cloud dependency.

Report exports require an authenticated session and apply owner-scoped queries;
responses are marked private and no-store. Exports have row limits but no
separate rate limit. See [security and deployment](security.md) for deployment
considerations.

## Accounts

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
otherwise it archives the account. There is currently no restore option. Existing
accounts receive type Other and an opening balance of zero when the account
migration is applied.

## Transactions

The Transactions page records income, expenses, and transfers. Amounts must
be positive and respect the account currency's decimal precision; MMK amounts
must be whole kyat. Income and expense categories are optional and must match
the transaction type. Dates are calendar dates in Asia/Yangon; an existing
timestamp is retained when its calendar date is not changed.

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

## Categories

Categories can be created, edited, and archived with a color and icon.
Archiving preserves history; archived categories remain visible but cannot be
selected for new transactions. Deleting an unreferenced category removes it
permanently; a referenced category is archived instead. There is no restore
option. A category type can change only while no transaction (including voids
or earlier revisions), budget, or recurring transaction references it.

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

## Contacts and debts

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

The Budgets page creates, edits, and permanently deletes spending budgets for
expense categories. Each budget has a positive amount, a supported ISO currency,
and an inclusive start and end date; the end date cannot precede the start date.
New budgets cannot use archived or income categories. An existing budget can
retain its archived category when other details are edited. Amounts follow the
selected currency's precision (MMK uses whole kyat).

Progress uses the all-time sum of matching non-voided expense transactions in
the same category and currency whose Asia/Yangon calendar date falls within the
inclusive budget range. Future-dated expenses count immediately; voided
transactions, income, transfers, other categories, and other currencies do not.
Currencies are never converted or combined. The list shows spent, remaining or
over-budget amounts, and a truncated two-decimal percentage. Budgets are
independent planning records and do not create transactions or change account
balances.

This phase supports **no-interest debts only**; fixed interest, other interest
calculations, and fees are not supported. Debt entries and payments do not
change account balances or create income/expense transactions.

Record cash, bank transfer, mobile wallet, or other payments on the debt detail
page. Payments use the debt currency, must be positive, and cannot exceed its
remaining balance. Remaining balance is original principal minus non-voided
payments, calculated exactly by PostgreSQL; original principal never changes.
Future-dated payments count immediately. Progress is truncated to two decimal
places and is capped at 99.99% until the balance is zero.

Each payment can store an external **Transaction ID** (up to 200 characters)
from a completed bank or mobile-wallet payment. It is required for Bank
transfer and Mobile wallet payments and optional for Cash and Other. The
Transaction ID appears on the payment detail, debt payment list, printed
receipt, payment email, payment history report and exports, and JSON data
export. A separate Reference number remains optional for every method.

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

## Due dates and reminders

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
are evaluated when pages are opened. Due-date reminders are not sent by email,
SMS, push, or external messaging. Optional payment receipt emails are separate;
see [email.md](email.md).

## Settings

Open **Settings** from the navigation; it has Profile, General, Debt Preferences,
Notifications, Payment & Receipt, Security, Backup & Data, and About sections.
Forms show saving, success, error, and unsaved-change states. Validation and
ownership checks run on the server; the client never supplies an owner ID.

- **Profile**: edit full name, optional phone number, and optional photo. Email
  is the protected sign-in identifier and is read-only here. Photos are PNG,
  JPEG, or WebP, up to 512 KB, stored as a data URL on the owner record.
- **General**: default currency (MMK by default), IANA timezone (Asia/Yangon by
  default), date format (DD/MM/YYYY, MM/DD/YYYY, or YYYY-MM-DD), language
  (English; Myanmar is stored as a prepared localization preference but interface
  text remains English), and theme (Light, Dark, or System). Theme previews
  immediately and is saved. The selected currency becomes the default on new
  accounts and debts; existing records are never converted. Selected timezone and
  date format apply to settings and receipt timestamps; existing ledger calendar
  rules (due dates, reminders, reports) remain on Asia/Yangon for consistency.
- **Debt Preferences**: defaults for newly created debts only—debt direction,
  interest type/rate and calculation method, default due date (none, 7, 15, 30,
  or custom days), and overpayment preference. Updating preferences never changes
  existing debts. The current debt engine still supports **no-interest debts
  only**; interest fields are validated and stored for future use but are not
  applied to calculations. Overpayment is disabled in the engine, so enabling it
  is rejected by server validation.
- **Notifications**: in-app due-date reminder toggle, default reminder schedule
  (1, 3, 7, or custom days before due date), due-today and overdue toggles.
  Preferences control which sections appear in the notification center. There is
  no background scheduler or email/SMS/push delivery for reminders; paid debts are excluded and
  dates continue to use Asia/Yangon.
- **Payment & Receipt**: default payment method for new payments, receipt prefix
  (1–12 uppercase letters/digits/hyphens, default PAY), automatic receipt number
  generation, display name, contact information, and footer message. When
  enabled, each new payment receives a unique receipt number such as
  `PAY-20261225-0001` allocated atomically per owner, prefix, and period. Each
  receipt snapshots the settings at issue time; later setting changes do not
  alter historical receipts or payments. Receipts can be previewed and printed
  from a payment's detail page, including a VOIDED marker for voided payments.
- **Security**: change password after verifying the current password (Argon2id,
  15–128 characters, must differ from current; other sessions are revoked),
  choose auto-logout after 15, 30, 60, or 240 minutes of inactivity (enforced on
  the server for authenticated pages and report/export requests), view account
  and session activity (creation date, last sign-in, current session), and sign
  out securely. Tokens and password hashes are never displayed.
- **Backup & Data**: download an owner-scoped JSON application data export with
  format/version metadata and a SHA-256 integrity digest, or the existing
  CSV/PDF reports. The JSON download excludes passwords, sessions, and database
  internals. No in-app restore is available: restoring uploaded files could
  corrupt financial history. Use the documented PostgreSQL backup and restore
  procedure in [deployment.md](deployment.md).
- **About**: application name, version, environment, technology stack, safe
  migration count/latest migration name, and copyright. Connection strings,
  secrets, and infrastructure details are never shown.

## Current scope

The schema defaults to MMK and `Asia/Yangon`. Monetary values are PostgreSQL
Decimal; MMK amounts must be whole kyat. Transfers are single records between
different owned accounts and cannot have a category.
Budget date ranges are inclusive. Account and category deletion is restricted
when referenced; archive fields are provided instead.

Interest, fees, and recurrence scheduling are not implemented. Future operations
must validate input and ownership server-side, prevent new activity on archived
accounts, preserve history, use decimal arithmetic, and handle dates in the
configured timezone.
