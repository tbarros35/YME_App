# Multi-stage Dockerfile for YME Backend
FROM node:20-alpine AS builder

WORKDIR /app
RUN apk add --no-cache openssl libc6-compat

COPY package*.json ./
COPY prisma ./prisma/
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
RUN npx prisma generate && npm run build

# Production Runner Stage
FROM node:20-alpine AS runner

WORKDIR /app
RUN apk add --no-cache openssl libc6-compat su-exec

ENV NODE_ENV=production
ENV PORT=3001

COPY package*.json ./
COPY prisma ./prisma/
# Só dependências de produção (prisma e tsx estão em "dependencies" para migrações/seed/scripts)
RUN npm ci --omit=dev && npx prisma generate && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY src ./src
COPY scripts ./scripts
COPY tsconfig.json ./

RUN mkdir -p /app/uploads && chown -R node:node /app

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/health || exit 1

# O volume de uploads pode ter sido criado por versões antigas (como root): corrige o dono e
# depois corre tudo como utilizador 'node' (sem privilégios de root).
# 1) migrações seguras (migrate deploy, nunca db push)  2) seed idempotente  3) servidor
CMD ["sh", "-c", "chown -R node:node /app/uploads && exec su-exec node sh -c 'npx tsx scripts/migrate.ts && npx tsx prisma/seed.ts && exec node dist/server.js'"]
