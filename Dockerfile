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

FROM nginx:alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/ /usr/share/nginx/html/
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O - http://127.0.0.1/healthz || exit 1
