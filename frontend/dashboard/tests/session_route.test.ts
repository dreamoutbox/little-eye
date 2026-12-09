import { describe, expect, it } from 'vitest';
import {
  buildSessionPathname,
  parseSessionIdFromPathname,
  ROOT_PATHNAME,
} from '../src/session_route';

describe('session_route', () => {
  it('parses a valid UUID pathname with or without trailing slash', () => {
    expect(parseSessionIdFromPathname('/d80f6c61-ae47-4c2b-b030-41ce9b3985f2')).toBe(
      'd80f6c61-ae47-4c2b-b030-41ce9b3985f2',
    );
    expect(parseSessionIdFromPathname('/D80F6C61-AE47-4C2B-B030-41CE9B3985F2/')).toBe(
      'd80f6c61-ae47-4c2b-b030-41ce9b3985f2',
    );
  });

  it('returns null for root and non-UUID paths', () => {
    expect(parseSessionIdFromPathname(ROOT_PATHNAME)).toBeNull();
    expect(parseSessionIdFromPathname('/sessions')).toBeNull();
    expect(parseSessionIdFromPathname('/d80f6c61-ae47-4c2b-b030-41ce9b3985f2/events')).toBeNull();
  });

  it('builds a root-relative session pathname', () => {
    expect(buildSessionPathname('d80f6c61-ae47-4c2b-b030-41ce9b3985f2')).toBe(
      '/d80f6c61-ae47-4c2b-b030-41ce9b3985f2',
    );
  });
});
