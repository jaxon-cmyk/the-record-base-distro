FROM node:22-alpine AS build

WORKDIR /app
COPY crm/web/package.json crm/web/package-lock.json ./
RUN npm ci
COPY crm/web ./
RUN npm run build

FROM nginx:1.27-alpine

COPY crm/web/nginx.local.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html/crm

EXPOSE 80
