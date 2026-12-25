#!/bin/sh
set -eu
node /app/docker/validate-production-env.mjs
# Payment emails are queued in the database and sent by a separate process.
# Run it beside the web server only, not for one-off commands such as migrations.
if [ "${EMAIL_ENABLED:-false}" = "true" ] && [ "$*" = "node server.js" ]; then
  (while true; do
    node_modules/.bin/tsx scripts/email-worker.ts || true
    sleep 10
  done) &
fi
exec "$@"
