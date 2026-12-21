FROM node:22-alpine AS base
WORKDIR /app
ENV TZ=Asia/Jakarta

COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY frontend/package.json ./frontend/

RUN npm ci --workspace=shared --workspace=frontend --include-workspace-root

COPY shared ./shared
COPY frontend ./frontend

ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY=""
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_TURNSTILE_SITE_KEY=$NEXT_PUBLIC_TURNSTILE_SITE_KEY

RUN npm run build -w shared && npm run build -w frontend

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV TZ=Asia/Jakarta

COPY --from=base /app/node_modules ./node_modules
COPY --from=base /app/shared/package.json ./shared/package.json
COPY --from=base /app/shared/dist ./shared/dist
COPY --from=base /app/frontend/package.json ./frontend/package.json
COPY --from=base /app/frontend/.next ./frontend/.next
COPY --from=base /app/frontend/public ./frontend/public

WORKDIR /app/frontend
EXPOSE 3000
CMD ["npm", "run", "start"]
