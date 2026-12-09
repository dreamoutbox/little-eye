import {
  STORAGE_KEY_ANON_ID,
  STORAGE_KEY_SESSION_ID,
  STORAGE_KEY_SESSION_SEQ,
} from './constants';
import { generateUuid } from './uuid';

/**
 * Manages client anonymous ID (`localStorage`), per-tab session ID (`sessionStorage`),
 * and a monotonic per-session sequence counter (`sessionStorage`), with in-memory
 * fallback when browser storage is unavailable.
 *
 * @example
 * ```ts
 * const storage = new IdentityStorage();
 * const anonId = storage.getAnonId();
 * const sessionId = storage.getSessionId();
 * const seq = storage.nextSeq();
 * ```
 */
export class IdentityStorage {
  private cachedAnonId: string | null = null;
  private cachedSessionId: string | null = null;
  private inMemorySeq = 0;

  /**
   * Returns the persistent anonymous browser UUID, creating and storing one on first access.
   *
   * @returns Stable anonymous UUID string.
   */
  public getAnonId(): string {
    const local = getSafeStorage('localStorage');
    const existing = readStorage(local, STORAGE_KEY_ANON_ID);
    if (existing) {
      this.cachedAnonId = existing;
      return existing;
    }

    if (!this.cachedAnonId) {
      this.cachedAnonId = generateUuid();
    }
    writeStorage(local, STORAGE_KEY_ANON_ID, this.cachedAnonId);
    return this.cachedAnonId;
  }

  /**
   * Returns the current tab's session UUID, creating and storing one if none exists yet.
   *
   * @returns Session UUID string persisted across reloads in the same tab.
   */
  public getSessionId(): string {
    const session = getSafeStorage('sessionStorage');
    const existing = readStorage(session, STORAGE_KEY_SESSION_ID);
    if (existing) {
      this.cachedSessionId = existing;
      return existing;
    }

    if (!this.cachedSessionId) {
      this.cachedSessionId = generateUuid();
    }
    writeStorage(session, STORAGE_KEY_SESSION_ID, this.cachedSessionId);
    return this.cachedSessionId;
  }

  /**
   * Increments and returns the monotonic per-session event sequence counter.
   *
   * @returns Positive integer sequence number starting at `1`.
   */
  public nextSeq(): number {
    const session = getSafeStorage('sessionStorage');
    const raw = readStorage(session, STORAGE_KEY_SESSION_SEQ);
    const stored = raw !== null ? Number.parseInt(raw, 10) : Number.NaN;
    const baseline = Number.isFinite(stored) && stored >= 0 ? stored : this.inMemorySeq;

    const next = baseline + 1;
    this.inMemorySeq = next;
    writeStorage(session, STORAGE_KEY_SESSION_SEQ, String(next));
    return next;
  }
}

function getSafeStorage(kind: 'localStorage' | 'sessionStorage'): Storage | null {
  try {
    if (typeof globalThis === 'undefined' || !(kind in globalThis)) {
      return null;
    }
    return globalThis[kind] ?? null;
  } catch {
    return null;
  }
}

function readStorage(storage: Storage | null, key: string): string | null {
  if (!storage) {
    return null;
  }
  try {
    const value = storage.getItem(key);
    return value && value.trim().length > 0 ? value : null;
  } catch {
    return null;
  }
}

function writeStorage(storage: Storage | null, key: string, value: string): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(key, value);
  } catch {
    // Ignore quota or private-browsing storage errors; in-memory cache remains valid.
  }
}
