#!/bin/sh
set -eu
node /app/docker/validate-production-env.mjs
exec "$@"
