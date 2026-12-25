# Authentication, security, and deployment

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

Settings are strictly per-owner. Every Settings Server Action derives the owner
from the authenticated session and validates all input on the server; no form
or API accepts a client-supplied owner ID. Updating profile, general, debt,
notification, payment/receipt, or security preferences never alters existing
debts, payments, or historical receipt snapshots. Password changes verify the
current password, hash the new password with Argon2id, and revoke other active
sessions while keeping the current session. Session tokens, password hashes,
and auth account records are never exposed in the UI, API responses, or data
exports.

Auto-logout is enforced server-side from the owner's selected duration using
session activity timestamps; expired sessions are deleted and require sign-in
again. The idle timer updates at most once per minute on authenticated requests.
This is an inactivity policy for authenticated requests, not a replacement for
short absolute session lifetime or HTTPS protections.

The owner JSON data export at `/api/settings/export` requires an authenticated
session, returns only that owner's records (excluding auth credentials and
sessions), includes a SHA-256 digest of the payload, and is sent with
`Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`.
CSV/PDF report exports apply the same authentication and owner scoping. The
application does not encrypt downloaded exports; store them privately. There is
no in-app restore endpoint. Receipt settings are snapshotted on each receipt,
and receipt numbers are unique per owner. Profile photo uploads are validated
client- and server-side (PNG/JPEG/WebP, maximum 512 KB decoded) and stored as
data URLs, so keep request-size limits in the reverse proxy reasonable.

Report exports require an authenticated session and apply owner-scoped queries;
responses are marked private and no-store. Exports have row limits but no
separate rate limit. The application-wide login throttle can deny access to
the owner if exhausted. No Content Security Policy is currently configured;
consider a tested nonce-based policy when deploying. Enforce HTTPS and access
controls at the ingress and protect downloaded reports and database backups.
This review is not an independent penetration test.

See [Docker production deployment](deployment.md) for runtime environment,
network, backup, and recovery procedures.
