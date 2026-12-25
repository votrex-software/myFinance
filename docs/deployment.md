# Docker production deployment

This deployment runs one Next.js application and PostgreSQL 17 on one Docker
host. It requires a separately configured trusted HTTPS reverse proxy. The
application is bound to the host's loopback interface; PostgreSQL is not
published to the host. Docker access and the host itself are privileged and
must be restricted. This configuration has not been deployed to your target
environment.

## Prerequisites and environment

Install Docker Engine with Docker Compose, provision an HTTPS hostname and
reverse proxy, and ensure the host has sufficient disk space for the database
and encrypted backups. Configure the proxy to forward requests to
`127.0.0.1:3000` (or the chosen `APP_PORT`), preserve the public host and
HTTPS scheme, limit request sizes, and restrict external access to
`/api/health`. Prevent untrusted access to the host and Docker networks.
Use one application instance; this Compose configuration does not provide
multi-instance cache coordination or highly available PostgreSQL.

From the project root:

```bash
cp .env.production.example .env.production
chmod 600 .env.production
```

Edit `.env.production` before proceeding:

- Set `POSTGRES_USER`, `POSTGRES_DB`, and a strong, unique
  `POSTGRES_PASSWORD`. PostgreSQL initializes these only on a new volume.
- Set `PRODUCTION_DATABASE_URL` with the same credentials and database. The
  default Compose database host is `db`, not `localhost`. URL-encode special
  characters or use URL-safe random passwords.
- Generate a separate `BETTER_AUTH_SECRET` of at least 32 characters and set
  `BETTER_AUTH_URL` to the exact public HTTPS origin, without a path. Never
  reuse the database password for the authentication secret.
- Optionally change `APP_PORT`, `APP_MEMORY_LIMIT`, and `DB_MEMORY_LIMIT`.
  The default timezone is `Asia/Yangon`; the application currently requires
  this timezone for its calendar rules.

For example, `openssl rand -hex 32` generates a URL-safe random value; run it
separately for each secret. Keep the environment file out of version control,
backups shared with others, and image build contexts. Docker administrators can
inspect container environment variables, so restrict Docker access and use a
trusted secret-management mechanism in environments that require one.

The app validates its production database URL, authentication secret, HTTPS
origin, and timezone at startup. The database and authentication credentials
are supplied at runtime, not during the image build. The image build uses only
non-secret placeholders.

## First start

The production Compose project uses a separate named volume from local
development. It starts empty; it does **not** copy existing development data.
To move existing data, create and verify a backup and restore it into a fresh
production database as described below before configuring the app to use it.

```bash
docker compose --env-file .env.production -f docker/compose.production.yaml build app tools
docker compose --env-file .env.production -f docker/compose.production.yaml up -d --wait db
docker compose --env-file .env.production -f docker/compose.production.yaml --profile tools run --rm tools
docker compose --env-file .env.production -f docker/compose.production.yaml --profile tools run --rm tools npm run auth:provision
docker compose --env-file .env.production -f docker/compose.production.yaml up -d --wait app
```

The tools service runs `prisma migrate deploy` by default. It applies pending
migrations without resetting the database; it is an explicit one-off command,
not an application startup hook. Provisioning is a separate interactive
operation and refuses to replace an existing owner's credentials. Do not run
it automatically during migrations or upgrades.

The app's `/api/health` endpoint returns only a generic status and checks a
database query. Restrict it at the reverse proxy; it does not require a session.
The app's container health check and PostgreSQL's readiness check are separate.
An unhealthy container is visible in `docker compose ps`; Compose's restart
policy restarts exited containers, not containers that merely become unhealthy.

Payment email is optional. If enabled, build and start the separate
`email-worker` service with the `email` profile after applying migrations.
Its setup, required environment variables, and webhook requirements are in
[email.md](email.md). Stop the worker as well as the app before migrations
or restores.

## Stop and update

Stop the app before a database migration or restore. To stop both services
without removing their containers or volume:

```bash
docker compose --env-file .env.production -f docker/compose.production.yaml stop
```

Before upgrading, verify a backup, review the new migrations and compatibility,
and plan downtime. Stop the app, update the project files, and then run:

```bash
docker compose --env-file .env.production -f docker/compose.production.yaml build app tools
docker compose --env-file .env.production -f docker/compose.production.yaml up -d --wait db
docker compose --env-file .env.production -f docker/compose.production.yaml --profile tools run --rm tools
docker compose --env-file .env.production -f docker/compose.production.yaml up -d --wait app
```

Check `docker compose --env-file .env.production -f docker/compose.production.yaml ps`
and verify sign-in and representative ledger operations through HTTPS.
Migrations can change schema and may not be reversible; do not assume that
rolling back the image rolls back the database. Never use `migrate dev`,
`migrate reset`, or `docker compose down -v` on production data. PostgreSQL's
named volume persists across ordinary container restarts and `stop`.

## Backup, verification, and restore

The in-app **Settings → Backup & Data** page can download an owner-scoped JSON
application data export (ledger data, settings, receipts, and integrity digest;
it excludes auth credentials and sessions) and existing CSV/PDF reports. That
export is not a full database backup and the application has no restore
feature. Use the PostgreSQL procedure below for complete backups and recovery.
Backups are manual: no scheduler is configured. The following Bash commands
create a PostgreSQL custom-format backup in the host's `backups/` directory:

```bash
umask 077
mkdir -p backups
BACKUP_FILE="backups/myfinance-$(date -u +%Y%m%dT%H%M%SZ).dump"
( set -o noclobber
  docker compose --env-file .env.production -f docker/compose.production.yaml exec -T db \
    sh -c 'exec pg_dump --format=custom -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$BACKUP_FILE"
)
```

Check the command's exit status. A failed or interrupted dump may leave an
incomplete file and must not be treated as a backup. List files and verify
that PostgreSQL can read the entire archive and produce SQL:

```bash
ls -lh backups/
test -s "$BACKUP_FILE"
docker compose --env-file .env.production -f docker/compose.production.yaml exec -T db \
  pg_restore --exit-on-error --file=/dev/null < "$BACKUP_FILE"
```

Reading the archive is not a substitute for a test restore. Store encrypted
copies off-host with restricted access; backups contain sensitive financial
and authentication data. Establish a retention policy appropriate to your
recovery requirements, such as daily copies for 30 days plus longer-term
monthly copies, and periodically test recovery. The example is a recommendation,
not an automated retention policy.

Restore only into a **new, explicitly named** database; never restore over the
live database. Stop the app, select a unique name, and run:

```bash
RESTORE_DB=myfinance_restore_check
docker compose --env-file .env.production -f docker/compose.production.yaml exec -T \
  -e RESTORE_DB="$RESTORE_DB" db \
  sh -c 'exec createdb -U "$POSTGRES_USER" "$RESTORE_DB"'
docker compose --env-file .env.production -f docker/compose.production.yaml exec -T \
  -e RESTORE_DB="$RESTORE_DB" db \
  sh -c 'exec pg_restore --exit-on-error --single-transaction --no-owner --no-acl -U "$POSTGRES_USER" -d "$RESTORE_DB"' \
  < "$BACKUP_FILE"
docker compose --env-file .env.production -f docker/compose.production.yaml exec -T \
  -e RESTORE_DB="$RESTORE_DB" db \
  sh -c 'exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$RESTORE_DB" -c '\''SELECT migration_name, finished_at, rolled_back_at FROM "_prisma_migrations" ORDER BY started_at;'\'''
```

If the database name already exists, `createdb` fails rather than overwriting
it. Check migration history and representative record counts, then test sign-in,
balances, exports, and reminders in an isolated environment. To use a restored
database for production, deliberately update `PRODUCTION_DATABASE_URL`,
confirm the correct database and compatible migration state, and restart the
app. Keep the original database and backup until recovery is verified.

## Troubleshooting

- Inspect `docker compose ... ps` and `docker compose ... logs app db`; avoid
  sharing logs containing sensitive information.
- A failed startup identifies missing or invalid configuration without printing
  secret values. Check the URL credentials match the initialized database.
  Changing `POSTGRES_PASSWORD` in the environment does not change an existing
  PostgreSQL role's password.
- If migrations fail, stop and investigate the error and migration history.
  Do not reset the database or resolve drift by deleting financial records.
- Check the HTTPS proxy and `BETTER_AUTH_URL` if sign-in or secure cookies fail.
  The application-wide login throttle and other security considerations are
  described in [security.md](security.md).
- Check disk space, container memory limits, PostgreSQL health, and the mounted
  named volume when diagnosing health or persistence problems. Container logs
  rotate, but exported backups need their own protected storage and retention.
