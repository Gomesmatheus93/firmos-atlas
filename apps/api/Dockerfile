# API do Firmos Atlas — build a partir da raiz do monorepo:
#   docker build -f apps/api/Dockerfile -t firmos-atlas-api .
FROM node:22-alpine
RUN apk add --no-cache openssl && corepack enable
WORKDIR /app

# dependências primeiro (cache de camadas)
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
COPY packages/verticals/package.json packages/verticals/
RUN pnpm install --frozen-lockfile --filter "@atlas/api..."

COPY packages packages
COPY apps/api apps/api
RUN pnpm --filter @atlas/api build

ENV NODE_ENV=production PORT=3333
EXPOSE 3333
WORKDIR /app/apps/api
# aplica as migrações pendentes (não apaga dados) e sobe o servidor
CMD ["sh", "-c", "pnpm exec prisma migrate deploy && exec node dist/server.js"]
