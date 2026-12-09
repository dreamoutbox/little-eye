import { HTTP_STATUS_UNAUTHORIZED } from './constants';

/**
 * Error thrown when a request to `api-server` fails with a non-2xx HTTP status or network error.
 */
export class ApiClientError extends Error {
  /** HTTP status code returned by the server, or `0` for transport/network failures. */
  readonly status: number;

  /**
   * Creates an `ApiClientError` for a failed API request.
   *
   * @param status - HTTP status code returned by `api-server`, or `0` when unreachable.
   * @param message - Human-readable failure description.
   * @example
   * ```ts
   * throw new ApiClientError(401, 'Unauthorized: check your X-API-Key in Settings.');
   * ```
   */
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
  }

  /**
   * Returns `true` when the failure was caused by a `401 Unauthorized` response.
   */
  isUnauthorized(): boolean {
    return this.status === HTTP_STATUS_UNAUTHORIZED;
  }
}
