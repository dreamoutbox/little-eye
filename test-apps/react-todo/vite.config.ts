import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const DEV_SERVER_PORT = 5174;
const API_PREFIX = '/api/';
const HTTP_STATUS_NOT_FOUND = 404;

/**
 * Vite dev middleware returning JSON 404 responses for `/api/*` requests so deliberate
 * failed-fetch triggers produce clean HTTP 404 network events without SPA fallback.
 *
 * @returns Vite plugin configuring the dev server middleware.
 * @example
 * plugins: [react(), apiNotFoundPlugin()]
 */
function apiNotFoundPlugin(): Plugin {
  return {
    name: 'api-not-found-handler',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (!request.url || !request.url.startsWith(API_PREFIX)) {
          next();
          return;
        }
        response.statusCode = HTTP_STATUS_NOT_FOUND;
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.end(JSON.stringify({ error: 'not_found' }));
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), apiNotFoundPlugin()],
  server: {
    port: DEV_SERVER_PORT,
    strictPort: true,
  },
});
