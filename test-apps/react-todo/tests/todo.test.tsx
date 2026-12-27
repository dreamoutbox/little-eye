import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TodoApp } from '../src/components/TodoApp';
import {
  CONSOLE_ERROR_MESSAGE,
  CONSOLE_ERROR_SOURCE,
  FAILED_FETCH_ENDPOINT,
  INGEST_ENDPOINT,
} from '../src/constants';

const mockStart = vi.fn();
const mockStop = vi.fn();
const mockIdentify = vi.fn();
const mockGetSessionId = vi.fn();
const mockGetAnonId = vi.fn();
const mockInit = vi.fn();

vi.mock('@little-eye/recorder', () => ({
  TraceRecorder: {
    init: (config: unknown) => mockInit(config),
  },
}));

describe('TodoApp', () => {
  beforeEach(() => {
    const mockRecorder = {
      start: mockStart,
      stop: mockStop,
      identify: mockIdentify,
      getSessionId: mockGetSessionId,
      getAnonId: mockGetAnonId,
    };
    mockStart.mockReturnValue(mockRecorder);
    mockIdentify.mockResolvedValue(undefined);
    mockGetSessionId.mockReturnValue('session-test-id');
    mockGetAnonId.mockReturnValue('anon-test-id');
    mockInit.mockReturnValue(mockRecorder);
  });

  afterEach(() => {
    cleanup();
    delete window.__LITTLE_EYE_CONFIG__;
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it('initializes TraceRecorder on mount and stops it on unmount', () => {
    const { unmount } = render(<TodoApp />);

    expect(mockInit).toHaveBeenCalledWith({ endpoint: INGEST_ENDPOINT });
    expect(mockStart).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('session-id')).toHaveTextContent('session-test-id');
    expect(screen.getByTestId('anon-id')).toHaveTextContent('anon-test-id');

    unmount();
    expect(mockStop).toHaveBeenCalledTimes(1);
  });

  it('uses runtime ingestEndpoint override from window.__LITTLE_EYE_CONFIG__', () => {
    window.__LITTLE_EYE_CONFIG__ = { ingestEndpoint: '/v1/trace' };

    render(<TodoApp />);

    expect(mockInit).toHaveBeenCalledWith({ endpoint: '/v1/trace' });
  });

  it('adds, toggles, and deletes todos', () => {
    render(<TodoApp />);

    const input = screen.getByLabelText('New todo');
    fireEvent.change(input, { target: { value: 'Verify DOM recording' } });
    fireEvent.submit(input.closest('form') as HTMLFormElement);

    expect(screen.getByText('Verify DOM recording')).toBeInTheDocument();

    const checkbox = screen.getByRole('checkbox');
    expect(checkbox).not.toBeChecked();

    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.queryByText('Verify DOM recording')).not.toBeInTheDocument();
  });

  it('calls recorder.identify and updates displayed user on sign in', async () => {
    render(<TodoApp />);

    const userInput = screen.getByLabelText('User ID');
    fireEvent.change(userInput, { target: { value: 'user-42' } });
    fireEvent.submit(userInput.closest('form') as HTMLFormElement);

    await waitFor(() => {
      expect(mockIdentify).toHaveBeenCalledWith('user-42');
    });
    expect(screen.getByTestId('current-user')).toHaveTextContent('user-42');
  });

  it('logs deliberate console.error when Trigger console.error is clicked', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<TodoApp />);

    fireEvent.click(screen.getByRole('button', { name: 'Trigger console.error' }));

    expect(errorSpy).toHaveBeenCalledWith(CONSOLE_ERROR_MESSAGE, {
      source: CONSOLE_ERROR_SOURCE,
    });
    expect(screen.getByTestId('action-status')).toHaveTextContent(CONSOLE_ERROR_MESSAGE);
  });

  it('calls failed fetch endpoint and reports HTTP 404 status', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ error: 'not_found' }), { status: 404 }));

    render(<TodoApp />);

    fireEvent.click(screen.getByRole('button', { name: 'Trigger failed fetch' }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(FAILED_FETCH_ENDPOINT);
    });
    expect(screen.getByTestId('action-status')).toHaveTextContent('HTTP 404');
  });
});
