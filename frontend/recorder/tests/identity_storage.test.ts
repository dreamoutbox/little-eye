import { beforeEach, describe, expect, it } from 'vitest';
import {
  STORAGE_KEY_ANON_ID,
  STORAGE_KEY_SESSION_ID,
  STORAGE_KEY_SESSION_SEQ,
} from '../src/constants';
import { IdentityStorage } from '../src/identity_storage';

const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('IdentityStorage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('creates and persists anon_id in localStorage across instances', () => {
    const first = new IdentityStorage();
    const anonId = first.getAnonId();

    expect(anonId).toMatch(UUID_V4_REGEX);
    expect(localStorage.getItem(STORAGE_KEY_ANON_ID)).toBe(anonId);

    const second = new IdentityStorage();
    expect(second.getAnonId()).toBe(anonId);
  });

  it('creates and persists session_id in sessionStorage across instances', () => {
    const first = new IdentityStorage();
    const sessionId = first.getSessionId();

    expect(sessionId).toMatch(UUID_V4_REGEX);
    expect(sessionStorage.getItem(STORAGE_KEY_SESSION_ID)).toBe(sessionId);

    const second = new IdentityStorage();
    expect(second.getSessionId()).toBe(sessionId);
  });

  it('increments monotonic sequence counter in sessionStorage', () => {
    const first = new IdentityStorage();
    expect(first.nextSeq()).toBe(1);
    expect(first.nextSeq()).toBe(2);
    expect(sessionStorage.getItem(STORAGE_KEY_SESSION_SEQ)).toBe('2');

    const second = new IdentityStorage();
    expect(second.nextSeq()).toBe(3);
  });
});
