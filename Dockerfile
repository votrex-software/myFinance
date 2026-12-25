FROM node:24.24.0-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS base
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

FROM base AS dependencies
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci

FROM dependencies AS build
COPY . .
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build?schema=public" \
    BETTER_AUTH_SECRET="build-only-placeholder-not-a-real-secret" \
    BETTER_AUTH_URL="https://build.invalid" \
    npm run build

FROM build AS tools
USER node
CMD ["./node_modules/.bin/prisma", "migrate", "deploy"]

FROM base AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000 TZ=Asia/Yangon
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# The pre-deploy command (prisma migrate deploy) runs in this image.
COPY --from=dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/prisma.config.ts ./
COPY --from=build --chown=node:node /app/docker/validate-production-env.mjs /app/docker/start.sh ./docker/
# The email worker (started by start.sh) runs from source with tsx.
COPY --from=build --chown=node:node /app/src ./src
COPY --from=build --chown=node:node /app/scripts/email-worker.ts ./scripts/
COPY --from=build --chown=node:node /app/tsconfig.json ./
USER node
EXPOSE 3000
ENTRYPOINT ["/bin/sh", "/app/docker/start.sh"]
CMD ["node", "server.js"]
