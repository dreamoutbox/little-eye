FROM node:22-slim AS recorder-builder

WORKDIR /workspace/frontend/recorder
COPY frontend/recorder/package.json frontend/recorder/package-lock.json ./
RUN npm ci
COPY frontend/recorder/ ./
RUN npm run build

FROM node:22-alpine AS runtime
COPY --from=recorder-builder /workspace/frontend/recorder/dist/recorder.global.js /workspace/frontend/recorder/dist/recorder.global.js
COPY test-apps/static-todo/ /workspace/test-apps/static-todo/

WORKDIR /workspace/test-apps/static-todo
ENV PORT=5175
EXPOSE 5175
CMD ["node", "server.mjs"]
