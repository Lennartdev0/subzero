# SUBZERO server + web UI. Build: docker build -t subzero .
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY apps/server/package.json apps/server/
COPY apps/desktop/package.json apps/desktop/
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/server apps/server
COPY apps/desktop apps/desktop
RUN npx vite build apps/desktop && npm run build -w @subzero/server

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    WEB_DIR=/app/web \
    SQLITE_PATH=/app/data/subzero.db
# The server is one bundled file; the web UI is the same React app as the desktop client.
COPY --from=build /app/apps/server/dist/server.js ./server.js
COPY --from=build /app/apps/desktop/dist ./web
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/v1/health >/dev/null || exit 1
CMD ["node", "server.js"]
