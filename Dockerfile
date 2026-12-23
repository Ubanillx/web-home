FROM node:24-alpine AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack enable pnpm && pnpm install --frozen-lockfile
COPY . .
ARG BUILD_MODE=production
RUN case "$BUILD_MODE" in \
    development) pnpm build:dev ;; \
    test) pnpm build:test ;; \
    production) pnpm build:prod ;; \
    *) echo "Invalid BUILD_MODE" >&2; exit 1 ;; \
    esac

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/.next/standalone/ ./
RUN mkdir -p /app/data && chown node:node /app/data
VOLUME /app/data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s CMD ["node", "-e", "fetch('http://127.0.0.1:3000/healthz').then(async r => { if (r.status !== 200 || await r.text() !== 'ok') process.exitCode = 1 }).catch(() => process.exitCode = 1)"]
CMD ["node", "server.js"]
