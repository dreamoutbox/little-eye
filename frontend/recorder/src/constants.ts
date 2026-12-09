/**
 * Shared constants for storage keys, batching defaults, and ingest API paths.
 */

export const STORAGE_KEY_ANON_ID = 'little_eye_anon_id';
export const STORAGE_KEY_SESSION_ID = 'little_eye_session_id';
export const STORAGE_KEY_SESSION_SEQ = 'little_eye_session_seq';

export const DEFAULT_FLUSH_INTERVAL_MS = 5000;
export const DEFAULT_MAX_BATCH_SIZE = 50;

export const PATH_TRACE = '/v1/trace';
export const PATH_IDENTIFY = '/v1/identify';

export const MAX_SERIALIZED_ARG_LENGTH = 2000;
export const MAX_CONSOLE_ARGS = 16;
export const MAX_SERIALIZE_DEPTH = 4;

export const DEFAULT_HTTP_METHOD = 'GET';
export const HTTP_SUCCESS_MIN = 200;
export const HTTP_ERROR_MIN = 400;
