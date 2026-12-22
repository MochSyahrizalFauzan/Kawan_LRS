# ==============================================================================
# KAWAN LRS Backend — Production Multi-Stage Dockerfile (Node 22 LTS Alpine)
# PT Len Railway Systems
# ==============================================================================

FROM node:22-alpine AS builder
WORKDIR /app
ENV TZ=Asia/Jakarta

COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY backend/package.json ./backend/

RUN npm ci --workspace=shared --workspace=backend --include-workspace-root

COPY shared ./shared
COPY backend ./backend

RUN npm run build -w shared \
 && npm run db:generate -w backend \
 && npm run build -w backend \
 && npm prune --omit=dev --workspace=shared --workspace=backend --include-workspace-root

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV TZ=Asia/Jakarta
ENV PORT=4000

RUN apk add --no-cache tzdata

COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/shared/package.json ./shared/package.json
COPY --from=builder --chown=node:node /app/shared/dist ./shared/dist
COPY --from=builder --chown=node:node /app/backend/package.json ./backend/package.json
COPY --from=builder --chown=node:node /app/backend/prisma ./backend/prisma
COPY --from=builder --chown=node:node /app/backend/dist ./backend/dist

WORKDIR /app/backend
USER node
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4000/api/health/ready').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/src/server.js"]
