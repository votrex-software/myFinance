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

Report exports require an authenticated session and apply owner-scoped queries;
responses are marked private and no-store. Exports have row limits but no
separate rate limit. The application-wide login throttle can deny access to
the owner if exhausted. No Content Security Policy is currently configured;
consider a tested nonce-based policy when deploying. Enforce HTTPS and access
controls at the ingress and protect downloaded reports and database backups.
This review is not an independent penetration test.

See [Docker production deployment](deployment.md) for runtime environment,
network, backup, and recovery procedures.
