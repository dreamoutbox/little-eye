FROM node:22-alpine AS builder
WORKDIR /app

COPY frontend/dashboard/package.json frontend/dashboard/package-lock.json ./
RUN npm ci

COPY frontend/dashboard/ ./
RUN npm run build

FROM nginx:alpine AS runtime
COPY docker/dashboard-nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
