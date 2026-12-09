import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DashboardApiClient } from '../src/api_client';
import { SessionsListView } from '../src/components/SessionsListView';
import type { SessionSummary } from '../src/types/session_summary';

function createSampleSessions(): SessionSummary[] {
  return [
    {
      session_id: '11111111-1111-1111-1111-111111111111',
      anon_id: 'anon-alpha-1234567890',
      user_id: 'user-alice',
      started_at: 1_700_000_000_000,
      ended_at: 1_700_000_015_000,
      url: 'http://localhost:4001/',
      user_agent: 'Mozilla/5.0',
      ip_address: '127.0.0.1',
      event_count: 42,
      error_count: 0,
    },
    {
      session_id: '22222222-2222-2222-2222-222222222222',
      anon_id: 'abcdefgh999988887777',
      user_id: null,
      started_at: 1_700_000_100_000,
      ended_at: 1_700_000_120_000,
      url: 'http://localhost:4002/todos',
      user_agent: 'Mozilla/5.0',
      ip_address: '127.0.0.1',
      event_count: 18,
      error_count: 2,
    },
  ];
}

describe('SessionsListView', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('displays user_id when present and truncated anon_id fallback with full tooltip', async () => {
    const sessions = createSampleSessions();
    const apiClient = {
      listSessions: vi.fn().mockResolvedValue({
        items: sessions,
        page: 1,
        page_size: 20,
        total: sessions.length,
      }),
      deleteSession: vi.fn(),
    } as unknown as DashboardApiClient;

    render(
      <SessionsListView
        apiClient={apiClient}
        onSelectSession={vi.fn()}
        onUnauthorized={vi.fn()}
      />,
    );

    expect(await screen.findByText('user-alice')).toBeInTheDocument();
    expect(screen.getByText('11111111-1111-1111-1111-111111111111')).toBeInTheDocument();
    expect(screen.getByText('22222222-2222-2222-2222-222222222222')).toBeInTheDocument();
    expect(screen.getByText('anon-alpha-1234567890')).toBeInTheDocument();
    expect(screen.getByText('abcdefgh999988887777')).toBeInTheDocument();

    const fallbackCell = screen.getByText('abcdefgh...');
    expect(fallbackCell).toHaveAttribute('title', 'abcdefgh999988887777');
  });

  it('submits search input to apiClient.listSessions', async () => {
    const sessions = createSampleSessions();
    const listSessions = vi.fn().mockResolvedValue({
      items: sessions,
      page: 1,
      page_size: 20,
      total: sessions.length,
    });
    const apiClient = {
      listSessions,
      deleteSession: vi.fn(),
    } as unknown as DashboardApiClient;

    render(
      <SessionsListView
        apiClient={apiClient}
        onSelectSession={vi.fn()}
        onUnauthorized={vi.fn()}
      />,
    );

    await screen.findByText('user-alice');

    const searchBox = screen.getByRole('searchbox', { name: 'Search sessions' });
    fireEvent.change(searchBox, { target: { value: '11111111' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

    await waitFor(() => {
      expect(listSessions).toHaveBeenLastCalledWith({
        page: 1,
        page_size: 20,
        from: undefined,
        to: undefined,
        has_errors: undefined,
        search: '11111111',
      });
    });
  });

  it('requires confirmation before deleting a session and reloads upon confirmation', async () => {
    const sessions = createSampleSessions();
    const listSessions = vi
      .fn()
      .mockResolvedValueOnce({
        items: sessions,
        page: 1,
        page_size: 20,
        total: 2,
      })
      .mockResolvedValueOnce({
        items: [sessions[1]],
        page: 1,
        page_size: 20,
        total: 1,
      });
    const deleteSession = vi.fn().mockResolvedValue({
      status: 'deleted',
      session_id: sessions[0].session_id,
    });

    const apiClient = {
      listSessions,
      deleteSession,
    } as unknown as DashboardApiClient;

    const confirmSpy = vi.spyOn(window, 'confirm');

    render(
      <SessionsListView
        apiClient={apiClient}
        onSelectSession={vi.fn()}
        onUnauthorized={vi.fn()}
      />,
    );

    await screen.findByText('user-alice');

    confirmSpy.mockReturnValueOnce(false);
    const deleteButtons = screen.getAllByRole('button', { name: 'Delete' });
    fireEvent.click(deleteButtons[0]);

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(deleteSession).not.toHaveBeenCalled();

    confirmSpy.mockReturnValueOnce(true);
    fireEvent.click(deleteButtons[0]);

    await waitFor(() => {
      expect(deleteSession).toHaveBeenCalledWith(sessions[0].session_id);
    });
    await waitFor(() => {
      expect(screen.queryByText('user-alice')).not.toBeInTheDocument();
    });
  });
});
