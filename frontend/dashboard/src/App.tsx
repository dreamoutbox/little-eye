import { useCallback, useEffect, useMemo, useState } from 'react';
import { DashboardApiClient } from './api_client';
import { SessionReplayView } from './components/SessionReplayView';
import { SessionsListView } from './components/SessionsListView';
import { SettingsView } from './components/SettingsView';
import { StatsSummaryView } from './components/StatsSummaryView';
import { DashboardTab } from './enums/dashboard_tab';
import {
  buildSessionPathname,
  parseSessionIdFromPathname,
  ROOT_PATHNAME,
} from './session_route';
import { loadDashboardSettings, saveDashboardSettings } from './settings_storage';
import type { DashboardSettings } from './types/dashboard_settings';
import type { SessionSummary } from './types/session_summary';

const TAB_ITEMS: ReadonlyArray<{ tab: DashboardTab; label: string }> = [
  { tab: DashboardTab.Sessions, label: 'Sessions' },
  { tab: DashboardTab.Stats, label: 'Stats' },
  { tab: DashboardTab.Settings, label: 'Settings' },
];

/**
 * Root dashboard shell coordinating navigation tabs, API client settings,
 * direct `/<session-id>` URL routing for replay, and `401 Unauthorized` prompts.
 *
 * @example
 * ```tsx
 * <App />
 * ```
 */
export function App() {
  const [settings, setSettings] = useState<DashboardSettings>(() => loadDashboardSettings());
  const [activeTab, setActiveTab] = useState<DashboardTab>(() =>
    loadDashboardSettings().apiKey.length > 0 ? DashboardTab.Sessions : DashboardTab.Settings,
  );
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(() =>
    parseSessionIdFromPathname(window.location.pathname),
  );
  const [selectedSessionMeta, setSelectedSessionMeta] = useState<SessionSummary | null>(null);
  const [authErrorMessage, setAuthErrorMessage] = useState<string | null>(null);

  const apiClient = useMemo(
    () => new DashboardApiClient(settings.apiBaseUrl, settings.apiKey),
    [settings.apiBaseUrl, settings.apiKey],
  );

  useEffect(() => {
    const handlePopState = () => {
      const routeSessionId = parseSessionIdFromPathname(window.location.pathname);
      setSelectedSessionId(routeSessionId);
      setSelectedSessionMeta(null);
      if (routeSessionId) {
        setActiveTab(DashboardTab.Sessions);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleUnauthorized = useCallback(() => {
    setAuthErrorMessage(
      'API server rejected the request (401 Unauthorized). Check your X-API-Key below.',
    );
    setActiveTab(DashboardTab.Settings);
  }, []);

  const handleSaveSettings = useCallback(
    (nextSettings: DashboardSettings) => {
      const persisted = saveDashboardSettings(nextSettings);
      setSettings(persisted);
      setAuthErrorMessage(null);

      const pendingSessionId =
        selectedSessionId ?? parseSessionIdFromPathname(window.location.pathname);
      if (pendingSessionId && persisted.apiKey.trim().length > 0) {
        setSelectedSessionId(pendingSessionId);
        setActiveTab(DashboardTab.Sessions);
      }
    },
    [selectedSessionId],
  );

  const handleSelectSession = useCallback((session: SessionSummary) => {
    setSelectedSessionId(session.session_id);
    setSelectedSessionMeta(session);
    setActiveTab(DashboardTab.Sessions);

    const nextPath = buildSessionPathname(session.session_id);
    if (window.location.pathname !== nextPath) {
      window.history.pushState(null, '', nextPath);
    }
  }, []);

  const handleBackToSessions = useCallback(() => {
    setSelectedSessionId(null);
    setSelectedSessionMeta(null);
    if (window.location.pathname !== ROOT_PATHNAME) {
      window.history.pushState(null, '', ROOT_PATHNAME);
    }
  }, []);

  const handleSelectTab = (tab: DashboardTab) => {
    setSelectedSessionId(null);
    setSelectedSessionMeta(null);
    if (window.location.pathname !== ROOT_PATHNAME) {
      window.history.pushState(null, '', ROOT_PATHNAME);
    }
    setActiveTab(tab);
  };

  const hasApiKey = settings.apiKey.trim().length > 0;

  return (
    <div className="app-shell">
      <header className="top-nav">
        <div className="brand-group">
          <span className="brand-mark">little-eye</span>
          <span className="brand-subtitle">Session Replay Dashboard</span>
        </div>

        <nav className="tab-nav" aria-label="Primary navigation">
          {TAB_ITEMS.map(({ tab, label }) => {
            const isCurrent = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                className={`tab-button ${isCurrent ? 'is-active' : ''}`}
                aria-current={isCurrent ? 'page' : undefined}
                onClick={() => handleSelectTab(tab)}
              >
                {label}
              </button>
            );
          })}
        </nav>

        <div className="connection-pill" title={settings.apiBaseUrl}>
          <span className={`status-dot ${hasApiKey ? 'is-ready' : 'is-missing'}`} />
          <span>{hasApiKey ? settings.apiBaseUrl : 'API key not set'}</span>
        </div>
      </header>

      <main className="main-content">
        {!hasApiKey && activeTab !== DashboardTab.Settings ? (
          <div className="alert alert-warning banner-row" role="alert">
            <span>
              No <code>X-API-Key</code> is configured. Set your API key in Settings before querying{' '}
              <code>api-server</code>.
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setActiveTab(DashboardTab.Settings)}
            >
              Open Settings
            </button>
          </div>
        ) : null}

        {activeTab === DashboardTab.Sessions && selectedSessionId ? (
          <SessionReplayView
            apiClient={apiClient}
            sessionId={selectedSessionId}
            initialSession={selectedSessionMeta}
            onBack={handleBackToSessions}
            onUnauthorized={handleUnauthorized}
          />
        ) : null}

        {activeTab === DashboardTab.Sessions && !selectedSessionId ? (
          <SessionsListView
            apiClient={apiClient}
            onSelectSession={handleSelectSession}
            onUnauthorized={handleUnauthorized}
          />
        ) : null}

        {activeTab === DashboardTab.Stats ? (
          <StatsSummaryView apiClient={apiClient} onUnauthorized={handleUnauthorized} />
        ) : null}

        {activeTab === DashboardTab.Settings ? (
          <SettingsView
            settings={settings}
            onSave={handleSaveSettings}
            authErrorMessage={authErrorMessage}
          />
        ) : null}
      </main>
    </div>
  );
}
