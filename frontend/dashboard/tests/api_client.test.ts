import { describe, expect, it, vi } from 'vitest';
import { ApiClientError, DashboardApiClient } from '../src/api_client';
import { HEADER_API_KEY } from '../src/constants';

describe('DashboardApiClient', () => {
  it('attaches X-API-Key header and serializes filter query parameters', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [],
          page: 2,
          page_size: 20,
          total: 0,
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    const client = new DashboardApiClient('http://localhost:3002/', 'secret-key-123', mockFetch);
    const result = await client.listSessions({
      page: 2,
      page_size: 20,
      from: 1000,
      to: 2000,
      has_errors: true,
      search: ' d80f6c61 ',
    });

    expect(result.page).toBe(2);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const [requestUrl, requestInit] = mockFetch.mock.calls[0];
    expect(requestUrl).toBe(
      'http://localhost:3002/v1/sessions?page=2&page_size=20&from=1000&to=2000&has_errors=true&search=d80f6c61',
    );
    const headers = new Headers(requestInit?.headers);
    expect(headers.get(HEADER_API_KEY)).toBe('secret-key-123');
  });

  it('sends X-API-Key on getSessionEvents, getStatsSummary, and deleteSession', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ session_id: 's-1', events: [] }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            total_sessions: 1,
            total_events: 10,
            sessions_with_errors: 0,
            error_rate: 0,
            sessions_per_day: [],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: 'deleted', session_id: 's-1' }), { status: 202 }),
      );

    const client = new DashboardApiClient('http://localhost:3002', 'my-key', mockFetch);
    await client.getSessionEvents('s-1');
    await client.getStatsSummary();
    await client.deleteSession('s-1');

    expect(mockFetch).toHaveBeenCalledTimes(3);
    for (const [, init] of mockFetch.mock.calls) {
      const headers = new Headers(init?.headers);
      expect(headers.get(HEADER_API_KEY)).toBe('my-key');
    }
    expect(mockFetch.mock.calls[2][1]?.method).toBe('DELETE');
  });

  it('throws ApiClientError with 401 status when server responds Unauthorized', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: 'unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const client = new DashboardApiClient('http://localhost:3002', 'bad-key', mockFetch);

    await expect(client.getStatsSummary()).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 401,
    });

    try {
      await client.getStatsSummary();
    } catch (error) {
      expect(error).toBeInstanceOf(ApiClientError);
      expect((error as ApiClientError).isUnauthorized()).toBe(true);
    }
  });
});
