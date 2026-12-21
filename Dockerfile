# Firmos Atlas — imagem única (API + site) para deploy em um só container
# (Easypanel, Coolify, Railway, Render…). Precisa só de um PostgreSQL ao lado.
#
#   docker build -t firmos-atlas .
#   docker run -p 80:80 -e DATABASE_URL=... -e JWT_SECRET=... firmos-atlas
#
# Variáveis obrigatórias: DATABASE_URL, JWT_SECRET.
# Recomendadas: PUBLIC_URL e WEB_ORIGIN (https://seu-dominio).
# Para separar API e site em containers diferentes, use apps/api/Dockerfile e apps/web/Dockerfile.
FROM node:22-alpine
RUN apk add --no-cache openssl && corepack enable
WORKDIR /app

# dependências primeiro (cache de camadas)
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY packages/verticals/package.json packages/verticals/
RUN pnpm install --frozen-lockfile --filter "@atlas/api..." --filter "@atlas/web..."

COPY packages packages
COPY apps/api apps/api
COPY apps/web apps/web
RUN pnpm --filter @atlas/web build && pnpm --filter @atlas/api build

ENV NODE_ENV=production \
    PORT=80 \
    WEB_DIST=/app/apps/web/dist \
    UPLOAD_DIR=/app/apps/api/uploads/
EXPOSE 80
# arquivos enviados (logos, fotos): monte um volume aqui para não perder no redeploy
VOLUME ["/app/apps/api/uploads"]
WORKDIR /app/apps/api
# aplica as migrações pendentes (não apaga dados) e sobe o servidor
CMD ["sh", "-c", "pnpm exec prisma migrate deploy && exec node dist/server.js"]
