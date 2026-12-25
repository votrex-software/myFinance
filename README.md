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

## Docker production setup

Configure `.env.production` from `.env.production.example` and provision a
trusted HTTPS reverse proxy. Follow the [production deployment guide](docs/deployment.md)
for container setup, migrations, startup, updates, backups, restores, and
troubleshooting. Production uses a separate database volume from local development.

## Documentation

- [Optional payment email setup](docs/email.md)
- [Features](docs/features.md)
- [Authentication, security, and deployment](docs/security.md)
- [Validation and testing](docs/testing.md)
- [Docker production deployment](docs/deployment.md)
