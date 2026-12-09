/** Root dashboard URL pathname. */
export const ROOT_PATHNAME = '/';

const SESSION_UUID_PATH_PATTERN =
  /^\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;

/**
 * Extracts a session UUID from a dashboard URL pathname (e.g. `/d80f6c61-ae47-4c2b-b030-41ce9b3985f2`).
 *
 * @param pathname - Browser location pathname to inspect.
 * @returns Normalized lowercase session UUID string, or `null` when not a session replay route.
 * @example
 * ```ts
 * parseSessionIdFromPathname('/d80f6c61-ae47-4c2b-b030-41ce9b3985f2');
 * // 'd80f6c61-ae47-4c2b-b030-41ce9b3985f2'
 * ```
 */
export function parseSessionIdFromPathname(pathname: string): string | null {
  const match = SESSION_UUID_PATH_PATTERN.exec(pathname.trim());
  if (!match) {
    return null;
  }
  return match[1].toLowerCase();
}

/**
 * Builds the browser pathname for viewing a specific session replay.
 *
 * @param sessionId - Target session UUID.
 * @returns Root-relative pathname `/<session-id>`.
 * @example
 * ```ts
 * buildSessionPathname('d80f6c61-ae47-4c2b-b030-41ce9b3985f2');
 * // '/d80f6c61-ae47-4c2b-b030-41ce9b3985f2'
 * ```
 */
export function buildSessionPathname(sessionId: string): string {
  return `/${encodeURIComponent(sessionId)}`;
}
