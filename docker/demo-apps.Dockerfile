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
RUN npm run build -- --base=/react-todo/

FROM nginx:alpine AS runtime
COPY docker/demo-apps-nginx.conf /etc/nginx/demo-apps.conf.template
COPY --chmod=755 docker/scripts/demo-apps-runtime-config.sh /docker-entrypoint.d/40-runtime-config.sh
COPY --from=builder /workspace/test-apps/react-todo/dist /usr/share/nginx/html/react-todo
COPY test-apps/static-todo/index.html test-apps/static-todo/styles.css test-apps/static-todo/app.js /usr/share/nginx/html/static-todo/
COPY --from=builder /workspace/frontend/recorder/dist/recorder.global.js /usr/share/nginx/html/static-todo/recorder.global.js
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
