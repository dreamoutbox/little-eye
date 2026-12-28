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

/** `rrweb` EventType numeric code for full DOM snapshots (`EventType.FullSnapshot`). */
export const RRWEB_FULL_SNAPSHOT_TYPE = 2;

/** `rrweb` EventType numeric code for incremental snapshots (`EventType.IncrementalSnapshot`). */
export const RRWEB_INCREMENTAL_SNAPSHOT_TYPE = 3;

/** `rrweb` EventType numeric code for viewport metadata (`EventType.Meta`). */
export const RRWEB_META_TYPE = 4;

/** `rrweb` EventType numeric code for custom events (`EventType.Custom`). */
export const RRWEB_CUSTOM_EVENT_TYPE = 5;

/** `rrweb` IncrementalSource numeric code for DOM mutations. */
export const RRWEB_SOURCE_MUTATION = 0;

/** `rrweb` IncrementalSource numeric code for mouse movement events. */
export const RRWEB_SOURCE_MOUSE_MOVE = 1;

/** `rrweb` IncrementalSource numeric code for mouse interactions (click, focus, etc.). */
export const RRWEB_SOURCE_MOUSE_INTERACTION = 2;

/** `rrweb` IncrementalSource numeric code for scroll events. */
export const RRWEB_SOURCE_SCROLL = 3;

/** `rrweb` IncrementalSource numeric code for viewport resizes. */
export const RRWEB_SOURCE_VIEWPORT_RESIZE = 4;

/** `rrweb` IncrementalSource numeric code for form input changes. */
export const RRWEB_SOURCE_INPUT = 5;

/** `rrweb` IncrementalSource numeric code for touch movement events. */
export const RRWEB_SOURCE_TOUCH_MOVE = 6;

/** `rrweb` IncrementalSource numeric code for media interactions. */
export const RRWEB_SOURCE_MEDIA_INTERACTION = 7;

/** `rrweb` IncrementalSource numeric code for drag events. */
export const RRWEB_SOURCE_DRAG = 12;

/** `rrweb` MouseInteractions numeric code for primary clicks. */
export const RRWEB_MOUSE_CLICK = 2;

/** `rrweb` MouseInteractions numeric code for context menu clicks. */
export const RRWEB_MOUSE_CONTEXT_MENU = 3;

/** `rrweb` MouseInteractions numeric code for double clicks. */
export const RRWEB_MOUSE_DBL_CLICK = 4;

/** `rrweb` custom event tag emitted for intercepted console calls. */
export const CUSTOM_EVENT_TAG_CONSOLE = 'console';

/** `rrweb` custom event tag emitted for intercepted fetch/XHR requests. */
export const CUSTOM_EVENT_TAG_NETWORK = 'network';

/** `rrweb` custom event tag emitted for page lifecycle markers such as reloads. */
export const CUSTOM_EVENT_TAG_LIFECYCLE = 'lifecycle';

/** Console severity level treated as an error entry. */
export const CONSOLE_ERROR_LEVEL = 'error';

/** Console severity level treated as a warning entry. */
export const CONSOLE_WARN_LEVEL = 'warn';

/** Supported replay speed multipliers shown on the player controller. */
export const PLAYBACK_SPEED_OPTIONS = [1, 2, 4, 8] as const;

/** Default normal replay speed multiplier. */
export const DEFAULT_PLAYBACK_SPEED = 1;

/** Seek step (ms) applied when pressing Left/Right arrow keys during replay. */
export const KEYBOARD_SEEK_STEP_MS = 5_000;

/** Minimum gap (ms) between active events before treating the interval as inactive. */
export const INACTIVE_PERIOD_THRESHOLD_MS = 4_000;

/** Lead time (ms) kept before the next active event when jumping past an idle gap. */
export const SKIP_PRE_ROLL_MS = 250;

/** Settle buffer (ms) kept after the previous active event before jumping past an idle gap. */
export const SKIP_POST_BUFFER_MS = 250;

/** Maximum time gap (ms) to coalesce consecutive text input events on the same element. */
export const INPUT_COALESCE_WINDOW_MS = 2_000;

/** Number of characters retained when truncating anonymous visitor IDs. */
export const TRUNCATED_ANON_ID_LENGTH = 8;

/** Number of milliseconds in a single UTC calendar day. */
export const MILLISECONDS_PER_DAY = 86_400_000;

/** Base REST path for session queries and deletion. */
export const API_PATH_SESSIONS = '/v1/sessions';

/** REST path for aggregate dashboard summary metrics. */
export const API_PATH_STATS_SUMMARY = '/v1/stats/summary';
