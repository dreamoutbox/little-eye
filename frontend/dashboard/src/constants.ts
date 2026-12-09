/** `localStorage` key storing the dashboard `X-API-Key` secret. */
export const STORAGE_API_KEY = 'little_eye_api_key';

/** `localStorage` key storing the `api-server` base URL. */
export const STORAGE_API_BASE_URL = 'little_eye_api_base_url';

/** Default local `api-server` base URL matching `docker-compose.yml`. */
export const DEFAULT_API_BASE_URL = 'http://localhost:3002';

/** Development-only API key hint matching `docker-compose.yml` defaults. */
export const DEFAULT_DEV_API_KEY_HINT = 'dev-api-key-change-me';

/** HTTP header name enforced by `api-server` authentication middleware. */
export const HEADER_API_KEY = 'X-API-Key';

/** Default number of sessions requested per page. */
export const DEFAULT_PAGE_SIZE = 20;

/** HTTP status returned when `X-API-Key` is missing or invalid. */
export const HTTP_STATUS_UNAUTHORIZED = 401;

/** Minimum HTTP status code treated as an error response in network telemetry. */
export const HTTP_STATUS_ERROR_THRESHOLD = 400;

/** `rrweb` EventType numeric code for custom events (`EventType.Custom`). */
export const RRWEB_CUSTOM_EVENT_TYPE = 5;

/** `rrweb` custom event tag emitted for intercepted console calls. */
export const CUSTOM_EVENT_TAG_CONSOLE = 'console';

/** `rrweb` custom event tag emitted for intercepted fetch/XHR requests. */
export const CUSTOM_EVENT_TAG_NETWORK = 'network';

/** Console severity level treated as an error entry. */
export const CONSOLE_ERROR_LEVEL = 'error';

/** Number of characters retained when truncating anonymous visitor IDs. */
export const TRUNCATED_ANON_ID_LENGTH = 8;

/** Number of milliseconds in a single UTC calendar day. */
export const MILLISECONDS_PER_DAY = 86_400_000;

/** Base REST path for session queries and deletion. */
export const API_PATH_SESSIONS = '/v1/sessions';

/** REST path for aggregate dashboard summary metrics. */
export const API_PATH_STATS_SUMMARY = '/v1/stats/summary';
