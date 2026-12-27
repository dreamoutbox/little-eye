import http from 'node:http';
import { readFile } from 'node:fs/promises';

const DEFAULT_PORT = 5175;
const HTTP_STATUS_OK = 200;
const HTTP_STATUS_NOT_FOUND = 404;
const HTTP_STATUS_METHOD_NOT_ALLOWED = 405;
const HTTP_STATUS_INTERNAL_ERROR = 500;
const API_PATH_PREFIX = '/api/';
const API_ROOT_PATH = '/api';

const MIME_JSON = 'application/json; charset=utf-8';
const MIME_HTML = 'text/html; charset=utf-8';
const MIME_CSS = 'text/css; charset=utf-8';
const MIME_JS = 'application/javascript; charset=utf-8';

const STATIC_ROUTES = new Map([
  ['/', { url: new URL('./index.html', import.meta.url), contentType: MIME_HTML }],
  ['/index.html', { url: new URL('./index.html', import.meta.url), contentType: MIME_HTML }],
  ['/styles.css', { url: new URL('./styles.css', import.meta.url), contentType: MIME_CSS }],
  ['/app.js', { url: new URL('./app.js', import.meta.url), contentType: MIME_JS }],
  [
    '/runtime-config.js',
    { url: new URL('./runtime-config.js', import.meta.url), contentType: MIME_JS },
  ],
  [
    '/recorder.global.js',
    {
      url: new URL('../../frontend/recorder/dist/recorder.global.js', import.meta.url),
      contentType: MIME_JS,
    },
  ],
]);

/**
 * Parses the listening port from the `PORT` environment variable, falling back to `5175`.
 *
 * @param rawPort - Optional string value from `process.env.PORT`.
 * @returns Validated TCP port number.
 * @example
 * const port = resolvePort(process.env.PORT);
 */
function resolvePort(rawPort) {
  const parsed = Number(rawPort);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 65535) {
    return DEFAULT_PORT;
  }
  return parsed;
}

/**
 * Writes a JSON HTTP response with the provided status code and payload.
 *
 * @param response - Node HTTP server response stream.
 * @param statusCode - HTTP status code to send.
 * @param payload - Serializable response object.
 * @example
 * sendJson(res, 404, { error: 'not_found' });
 */
function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, { 'Content-Type': MIME_JSON });
  response.end(JSON.stringify(payload));
}

/**
 * Extracts the normalized URL pathname from an incoming HTTP request.
 *
 * @param request - Incoming Node HTTP request.
 * @returns Request pathname without query parameters.
 * @example
 * const pathname = readPathname(req);
 */
function readPathname(request) {
  const rawUrl = request.url ?? '/';
  const parsed = new URL(rawUrl, 'http://localhost');
  return parsed.pathname;
}

/**
 * Handles incoming HTTP requests for static todo assets, the built IIFE recorder bundle,
 * and deliberate 404 `/api/*` endpoints.
 *
 * @param request - Incoming Node HTTP request.
 * @param response - Outgoing Node HTTP response.
 * @example
 * const server = http.createServer(handleRequest);
 */
async function handleRequest(request, response) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    sendJson(response, HTTP_STATUS_METHOD_NOT_ALLOWED, { error: 'method_not_allowed' });
    return;
  }

  const pathname = readPathname(request);
  if (pathname === API_ROOT_PATH || pathname.startsWith(API_PATH_PREFIX)) {
    sendJson(response, HTTP_STATUS_NOT_FOUND, { error: 'not_found' });
    return;
  }

  const asset = STATIC_ROUTES.get(pathname);
  if (!asset) {
    sendJson(response, HTTP_STATUS_NOT_FOUND, { error: 'not_found' });
    return;
  }

  try {
    const content = await readFile(asset.url);
    response.writeHead(HTTP_STATUS_OK, { 'Content-Type': asset.contentType });
    if (request.method === 'HEAD') {
      response.end();
      return;
    }
    response.end(content);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'failed_to_read_asset';
    sendJson(response, HTTP_STATUS_INTERNAL_ERROR, { error: detail });
  }
}

const port = resolvePort(process.env.PORT);
const server = http.createServer((request, response) => {
  void handleRequest(request, response);
});

server.listen(port, () => {
  console.log(`static-todo server listening at http://localhost:${port}`);
});
