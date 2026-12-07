# syntax=docker/dockerfile:1
# One image holds the web app and the API. Built for linux/amd64 and linux/arm64.

# The build stage runs on the builder's own processor: its output is plain JavaScript that runs on either.
FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY web/package.json web/
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
RUN npm ci --no-audit --no-fund
COPY tsconfig.base.json ./
COPY shared shared
COPY server server
COPY web web
RUN npm run build

# Only the server's runtime packages. They are all plain JavaScript (no native add-ons), so they too are
# installed on the builder's processor, and the final stage needs no RUN step. That keeps the arm64 build
# fast and free of emulation. If a package with a native add-on is ever added, drop --platform here.
FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --omit=dev --workspace server --include-workspace-root=false --no-audit --no-fund

FROM node:22-bookworm-slim
ARG KUDO_VERSION
ENV NODE_ENV=production \
    PORT=3000 \
    WEB_DIR=/app/web/dist \
    KUDO_VERSION=${KUDO_VERSION}
WORKDIR /app
COPY --from=deps /app/node_modules node_modules
COPY package.json ./
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/server/drizzle server/drizzle
COPY --from=build /app/web/dist web/dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server/dist/index.js"]
