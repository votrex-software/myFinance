# Payment receipt email setup

Payment emails are optional and disabled by default. They disclose the
contact's name, debt title, debt direction, original principal, payment
amount, totals, balance, date, method, transaction ID when present, optional
reference and notes to Resend and to the contact. Ensure the contact's address and disclosure are appropriate
before enabling them. Due-date reminders remain in-app only.

## Resend and DNS

1. Create a Resend account and a sending domain. Follow Resend's domain setup
   instructions to publish the required SPF and DKIM DNS records and wait for
   domain verification. Configure DMARC according to your domain policy.
2. Create a restricted sending API key and keep it secret. Select an
   `EMAIL_FROM` address on the verified domain; `Name <address@domain>` is also
   supported.
3. Configure an HTTPS webhook at
   `https://YOUR_PUBLIC_HOST/api/webhooks/resend` and subscribe to
   `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`,
   `email.complained`, and `email.failed`. Copy its signing secret. Allow this
   endpoint through the reverse proxy without a login; it verifies signatures
   using the raw request body.

In the local or production environment file, set:

```text
EMAIL_ENABLED=true
RESEND_API_KEY=<server-only API key>
EMAIL_FROM=receipts@your-verified-domain
EMAIL_REPLY_TO=
RESEND_WEBHOOK_SECRET=<webhook signing secret>
```

Never commit these values, use `NEXT_PUBLIC_` variables, or share them in logs.
Docker administrators can inspect container environments. Local webhook
testing requires a trusted public HTTPS endpoint routed to the application.
The optional reply-to setting can be overridden in notification settings.

In **Settings → Notifications**, enable payment emails, the desired debt
directions, and optionally the default receipt checkbox. These settings are
initially off. The payment form can disable email for an individual payment.
Only the stored email address of the authenticated owner's contact is used.
The payment must have a generated receipt; when receipt numbering is disabled,
the notification is skipped and its reason appears in email history.

## Running and testing

Apply migrations before starting the application and worker. For local
development, start the application normally and run `npm run email:worker`
in a separate terminal. In production, after following the deployment guide:

```bash
docker compose --env-file .env.production -f docker/compose.production.yaml --profile email build email-worker
docker compose --env-file .env.production -f docker/compose.production.yaml --profile email up -d email-worker
```

The worker needs database and outbound HTTPS access. Its durable PostgreSQL
outbox survives restarts; no in-process fire-and-forget task is used. Stop the
worker before migrations, restores, or updates. Restart it with the new image
after migration. Running the worker without enabling email will not send.

For safe development without sending real mail, leave `EMAIL_ENABLED=false`.
The payment form may be checked to exercise the recorded skipped state. Run
`npx vitest run src/server/email.test.ts src/server/email-webhook.test.ts --no-file-parallelism`
against the configured disposable test database to exercise sending and
webhooks with mocked provider responses and synthetic data; the tests never
contact Resend. For a live provider check, configure a verified domain and
webhook, then deliberately use a Resend test recipient or an address you
control. Verify the record and event in Resend and in **Payment email history**.
Do not treat an API acceptance as delivery.

## Delivery, retries, and troubleshooting

The payment and outbox record commit together. Sending happens afterwards;
provider failure cannot roll back a committed payment. Invalid or missing
recipients, disabled preferences, and missing receipts are recorded as skipped.
If the payment changes before sending, the unsent notification is cancelled.
If an attempt might already have reached Resend, its status becomes uncertain
and requires investigation rather than risking a duplicate.

The worker retries transient failures with backoff, using the same idempotency
key and a maximum of five attempts. Resend retains idempotency keys for 24
hours; this application stops uncertain retries after 23 hours as a safety
margin. Manual retry is available only for eligible definite failures, is
rate-limited, and cannot override uncertain delivery. `SENT` means accepted by
Resend; `DELIVERED` means accepted by the recipient's mail server, not read.
Bounce and complaint events are retained separately. The application stores
sanitized failure reasons and individual attempt records, not API keys or full
rendered messages.

If messages remain pending, check the worker is running, the database is
healthy, and email is enabled in both environment and settings. For failed
messages, check domain verification, sender address, API key permissions,
contact address, and Resend's dashboard. If a webhook cannot find its message
yet, the endpoint responds with a retryable error. A missing or invalid signing
secret prevents webhook processing. Sender and reply-to values are captured
when the payment is recorded; correcting them later affects new notifications,
not the historical snapshot.
