FROM node:22-alpine AS base
WORKDIR /app
ENV TZ=Asia/Jakarta

COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY backend/package.json ./backend/

RUN npm ci --workspace=shared --workspace=backend --include-workspace-root

COPY shared ./shared
COPY backend ./backend

RUN npm run build -w shared && npm run db:generate -w backend && npm run build -w backend

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV TZ=Asia/Jakarta

COPY --from=base /app/node_modules ./node_modules
COPY --from=base /app/shared/package.json ./shared/package.json
COPY --from=base /app/shared/dist ./shared/dist
COPY --from=base /app/backend/package.json ./backend/package.json
COPY --from=base /app/backend/prisma ./backend/prisma
COPY --from=base /app/backend/dist ./backend/dist

WORKDIR /app/backend
EXPOSE 4000
CMD ["node", "dist/src/server.js"]
