# syntax=docker/dockerfile:1
# Image Nginx de production (T-01, plan v1.2, § 2.1–2.2). Contexte : docker/prod/web/ ; contexte
# additionnel « frontend » = frontend/ d'une COPIE PROPRE du commit (deploy/build.sh). Seuls les fichiers
# nécessaires à la construction sont copiés (liste explicite).

FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY --from=frontend package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY --from=frontend index.html vite.config.ts tsconfig.json tsconfig.app.json tsconfig.node.json ./
COPY --from=frontend public ./public
COPY --from=frontend src ./src
RUN npm run build

FROM nginx:1.28-alpine
RUN rm -f /etc/nginx/conf.d/default.conf
COPY nginx.conf /etc/nginx/nginx.conf
COPY default.conf.template /etc/nginx/templates/default.conf.template
COPY maintenance.html /usr/share/nginx/maintenance/maintenance.html
COPY --from=build /app/dist /usr/share/nginx/html
COPY jobdating-common.inc jobdating-fastcgi.inc /etc/nginx/conf.d/
