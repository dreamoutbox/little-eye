import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_API_BASE_URL, STORAGE_API_BASE_URL } from '../src/constants';
import { loadDashboardSettings, normalizeApiBaseUrl } from '../src/settings_storage';

describe('settings_storage runtime config', () => {
  afterEach(() => {
    window.localStorage.clear();
    delete window.__LITTLE_EYE_CONFIG__;
  });

  it('falls back to DEFAULT_API_BASE_URL when neither storage nor runtime config is set', () => {
    const settings = loadDashboardSettings();
    expect(settings.apiBaseUrl).toBe(DEFAULT_API_BASE_URL);
  });

  it('uses runtime apiBaseUrl when localStorage has no override', () => {
    window.__LITTLE_EYE_CONFIG__ = { apiBaseUrl: 'http://203.0.113.10:3002/' };
    const settings = loadDashboardSettings();
    expect(settings.apiBaseUrl).toBe('http://203.0.113.10:3002');
  });

  it('prefers localStorage apiBaseUrl over runtime config when explicitly saved', () => {
    window.__LITTLE_EYE_CONFIG__ = { apiBaseUrl: 'http://203.0.113.10:3002' };
    window.localStorage.setItem(STORAGE_API_BASE_URL, 'http://custom.example.com:3002');
    const settings = loadDashboardSettings();
    expect(settings.apiBaseUrl).toBe('http://custom.example.com:3002');
  });

  it('normalizes empty input back to runtime apiBaseUrl', () => {
    window.__LITTLE_EYE_CONFIG__ = { apiBaseUrl: 'http://203.0.113.10:3002' };
    expect(normalizeApiBaseUrl('   ')).toBe('http://203.0.113.10:3002');
  });
});
