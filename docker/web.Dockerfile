# syntax=docker/dockerfile:1
# Frontend PWA servi par nginx ; nginx relaie /api vers l'API en ajoutant X-API-Key
# côté serveur (la clé n'est jamais dans le bundle JavaScript).
FROM node:20-alpine AS build
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM nginx:1.27-alpine
COPY docker/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /web/dist /usr/share/nginx/html
EXPOSE 8080
