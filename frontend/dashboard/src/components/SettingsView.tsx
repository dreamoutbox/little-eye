import { type FormEvent, useEffect, useState } from 'react';
import { DEFAULT_API_BASE_URL, DEFAULT_DEV_API_KEY_HINT } from '../constants';
import type { DashboardSettings } from '../types/dashboard_settings';

/**
 * Props for `SettingsView`.
 */
export interface SettingsViewProps {
  /** Currently active dashboard connection settings. */
  settings: DashboardSettings;
  /** Callback invoked when the user saves updated settings. */
  onSave: (settings: DashboardSettings) => void;
  /** Optional `401 Unauthorized` prompt surfaced by failed API calls. */
  authErrorMessage?: string | null;
}

/**
 * Configuration form for persisting the `api-server` base URL and `X-API-Key` secret in `localStorage`.
 *
 * @param props - Current settings, save handler, and optional auth error banner text.
 * @example
 * ```tsx
 * <SettingsView settings={settings} onSave={handleSaveSettings} />
 * ```
 */
export function SettingsView({ settings, onSave, authErrorMessage }: SettingsViewProps) {
  const [apiBaseUrl, setApiBaseUrl] = useState<string>(settings.apiBaseUrl);
  const [apiKey, setApiKey] = useState<string>(settings.apiKey);
  const [savedNotice, setSavedNotice] = useState<boolean>(false);

  useEffect(() => {
    setApiBaseUrl(settings.apiBaseUrl);
    setApiKey(settings.apiKey);
  }, [settings.apiBaseUrl, settings.apiKey]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave({ apiBaseUrl, apiKey });
    setSavedNotice(true);
  };

  const handleApplyDevDefaults = () => {
    setApiBaseUrl(DEFAULT_API_BASE_URL);
    setApiKey(DEFAULT_DEV_API_KEY_HINT);
    setSavedNotice(false);
  };

  const handleClearKey = () => {
    setApiKey('');
    onSave({ apiBaseUrl, apiKey: '' });
    setSavedNotice(false);
  };

  return (
    <section className="settings-view">
      <div className="alert alert-warning" role="note">
        <strong>Dev-grade authentication only:</strong> Static <code>X-API-Key</code> auth uses a
        single shared secret stored in browser <code>localStorage</code> with no per-user keys or
        rotation. Replace with real authentication before any non-local or production deployment.
      </div>

      {authErrorMessage ? (
        <div className="alert alert-error" role="alert">
          {authErrorMessage}
        </div>
      ) : null}

      <form className="card settings-form" onSubmit={handleSubmit}>
        <h2>API Connection Settings</h2>

        <label className="field-group">
          <span>API Base URL</span>
          <input
            type="url"
            required
            placeholder={DEFAULT_API_BASE_URL}
            value={apiBaseUrl}
            onChange={(event) => {
              setApiBaseUrl(event.target.value);
              setSavedNotice(false);
            }}
          />
        </label>

        <label className="field-group">
          <span>X-API-Key</span>
          <input
            type="password"
            placeholder={`e.g. ${DEFAULT_DEV_API_KEY_HINT}`}
            value={apiKey}
            onChange={(event) => {
              setApiKey(event.target.value);
              setSavedNotice(false);
            }}
          />
          <small className="muted-text">
            Default local compose key: <code>{DEFAULT_DEV_API_KEY_HINT}</code>
          </small>
        </label>

        <div className="settings-actions">
          <button type="submit" className="btn btn-primary">
            Save Settings
          </button>
          <button type="button" className="btn btn-secondary" onClick={handleApplyDevDefaults}>
            Use Local Defaults
          </button>
          <button type="button" className="btn btn-danger" onClick={handleClearKey}>
            Clear Key
          </button>
        </div>

        {savedNotice ? (
          <div className="alert alert-success" role="status">
            Settings saved to localStorage.
          </div>
        ) : null}
      </form>
    </section>
  );
}
