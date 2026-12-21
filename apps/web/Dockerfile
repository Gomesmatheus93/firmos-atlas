# Frontend do Firmus Atlas — build a partir da raiz do monorepo:
#   docker build -f apps/web/Dockerfile -t firmus-atlas-web .
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY packages/verticals/serraria/package.json packages/verticals/serraria/
RUN pnpm install --frozen-lockfile --filter "@atlas/web..."
COPY packages packages
COPY apps/web apps/web
RUN pnpm --filter @atlas/web build

FROM nginx:1.27-alpine
ENV API_UPSTREAM=http://api:3333
COPY apps/web/deploy/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
