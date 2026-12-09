FROM node:22-slim AS builder

WORKDIR /workspace/frontend/recorder
COPY frontend/recorder/package.json frontend/recorder/package-lock.json ./
RUN npm ci
COPY frontend/recorder/ ./
RUN npm run build

WORKDIR /workspace/test-apps/react-todo
COPY test-apps/react-todo/package.json test-apps/react-todo/package-lock.json ./
RUN npm ci
COPY test-apps/react-todo/ ./
RUN npm run build

FROM nginx:alpine AS runtime
COPY docker/react-todo-nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /workspace/test-apps/react-todo/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
