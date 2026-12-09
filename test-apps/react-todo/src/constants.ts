/** Default ingest endpoint for local `ingest-server`. */
export const INGEST_ENDPOINT = 'http://localhost:3001/v1/trace';

/** Same-origin nonexistent API route used to produce an HTTP 404 failed network event. */
export const FAILED_FETCH_ENDPOINT = '/api/nonexistent-endpoint';

/** Deliberate console error message emitted by the telemetry trigger button. */
export const CONSOLE_ERROR_MESSAGE = 'Deliberate react-todo error';

/** Metadata tag attached to the deliberate `console.error` call. */
export const CONSOLE_ERROR_SOURCE = 'react-todo';

/** Display label shown before `recorder.identify()` is called. */
export const ANONYMOUS_USER_LABEL = 'Anonymous';
