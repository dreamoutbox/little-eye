import { useEffect, useRef, useState, type FormEvent } from 'react';
import { TraceRecorder } from '@little-eye/recorder';
import { ActionStatusKind } from '../action_status_kind';
import {
  ANONYMOUS_USER_LABEL,
  CONSOLE_ERROR_MESSAGE,
  CONSOLE_ERROR_SOURCE,
  FAILED_FETCH_ENDPOINT,
} from '../constants';
import { resolveIngestEndpoint } from '../runtime_config';
import type { TodoItem } from '../todo_item';

interface StatusBanner {
  kind: ActionStatusKind;
  message: string;
}

/**
 * Interactive todo list application wired to `@little-eye/recorder` via ESM import
 * for validating DOM mutations, user identification, console errors, and failed fetches.
 *
 * @returns Rendered React todo application shell.
 * @example
 * <TodoApp />
 */
export function TodoApp() {
  const recorderRef = useRef<TraceRecorder | null>(null);
  const nextIdRef = useRef<number>(1);

  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [todoDraft, setTodoDraft] = useState<string>('');
  const [userIdDraft, setUserIdDraft] = useState<string>('');
  const [currentUser, setCurrentUser] = useState<string>(ANONYMOUS_USER_LABEL);
  const [sessionId, setSessionId] = useState<string>('-');
  const [anonId, setAnonId] = useState<string>('-');
  const [status, setStatus] = useState<StatusBanner>({
    kind: ActionStatusKind.Idle,
    message: '',
  });

  useEffect(() => {
    const recorder = TraceRecorder.init({ endpoint: resolveIngestEndpoint() }).start();
    recorderRef.current = recorder;
    setSessionId(recorder.getSessionId());
    setAnonId(recorder.getAnonId());

    return () => {
      recorder.stop();
      recorderRef.current = null;
    };
  }, []);

  /**
   * Adds a new non-empty todo item from `todoDraft` and resets the input field.
   *
   * @param event - Form submission event.
   */
  function handleAddTodo(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const trimmed = todoDraft.trim();
    if (!trimmed) {
      return;
    }

    const id = nextIdRef.current;
    nextIdRef.current += 1;
    setTodos((prev) => [...prev, { id, title: trimmed, completed: false }]);
    setTodoDraft('');
  }

  /**
   * Toggles the `completed` status for the todo matching `todoId`.
   *
   * @param todoId - Identifier of the todo item to toggle.
   */
  function handleToggleTodo(todoId: number): void {
    setTodos((prev) =>
      prev.map((todo) =>
        todo.id === todoId ? { ...todo, completed: !todo.completed } : todo,
      ),
    );
  }

  /**
   * Deletes the todo item matching `todoId` from local state.
   *
   * @param todoId - Identifier of the todo item to remove.
   */
  function handleDeleteTodo(todoId: number): void {
    setTodos((prev) => prev.filter((todo) => todo.id !== todoId));
  }

  /**
   * Associates the active session with the entered user ID via `recorder.identify()`.
   *
   * @param event - Form submission event.
   */
  async function handleIdentifySubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const trimmedUserId = userIdDraft.trim();
    if (!trimmedUserId) {
      setStatus({
        kind: ActionStatusKind.Error,
        message: 'Enter a non-empty user ID to identify.',
      });
      return;
    }

    if (recorderRef.current) {
      await recorderRef.current.identify(trimmedUserId);
    }
    setCurrentUser(trimmedUserId);
    setStatus({
      kind: ActionStatusKind.Success,
      message: `Identified session as ${trimmedUserId}`,
    });
  }

  /**
   * Emits a deliberate `console.error` entry for recorder console capture validation.
   */
  function handleTriggerConsoleError(): void {
    console.error(CONSOLE_ERROR_MESSAGE, { source: CONSOLE_ERROR_SOURCE });
    setStatus({
      kind: ActionStatusKind.Error,
      message: `Logged console.error: ${CONSOLE_ERROR_MESSAGE}`,
    });
  }

  /**
   * Issues a fetch request to `/api/nonexistent-endpoint` to trigger an HTTP 404 network event.
   */
  async function handleTriggerFailedFetch(): Promise<void> {
    try {
      const response = await fetch(FAILED_FETCH_ENDPOINT);
      setStatus({
        kind: ActionStatusKind.Error,
        message: `Fetch ${FAILED_FETCH_ENDPOINT} returned HTTP ${response.status}`,
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'network error';
      setStatus({
        kind: ActionStatusKind.Error,
        message: `Fetch ${FAILED_FETCH_ENDPOINT} failed: ${detail}`,
      });
    }
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <h1>React Todo</h1>
          <p className="subtitle">ESM @little-eye/recorder validation app</p>
        </div>
        <div className="identity-meta">
          <span className="badge">
            User: <strong data-testid="current-user">{currentUser}</strong>
          </span>
          <span className="meta-line">
            Session: <code data-testid="session-id">{sessionId}</code>
          </span>
          <span className="meta-line">
            Anon: <code data-testid="anon-id">{anonId}</code>
          </span>
        </div>
      </header>

      <section className="card" aria-labelledby="identify-heading">
        <h2 id="identify-heading">Sign in / Identify</h2>
        <form className="inline-form" onSubmit={(event) => void handleIdentifySubmit(event)}>
          <label className="sr-only" htmlFor="user-id-input">
            User ID
          </label>
          <input
            id="user-id-input"
            type="text"
            placeholder="Enter user ID (e.g. user-123)"
            value={userIdDraft}
            onChange={(event) => setUserIdDraft(event.target.value)}
            autoComplete="off"
          />
          <button type="submit">Identify</button>
        </form>
      </section>

      <section className="card" aria-labelledby="todos-heading">
        <h2 id="todos-heading">Todos</h2>
        <form className="inline-form" onSubmit={handleAddTodo}>
          <label className="sr-only" htmlFor="todo-input">
            New todo
          </label>
          <input
            id="todo-input"
            type="text"
            placeholder="What needs to be done?"
            value={todoDraft}
            onChange={(event) => setTodoDraft(event.target.value)}
            autoComplete="off"
          />
          <button type="submit">Add Todo</button>
        </form>

        <ul className="todo-list" aria-label="Todo items">
          {todos.map((todo) => (
            <li
              key={todo.id}
              className={todo.completed ? 'todo-item completed' : 'todo-item'}
            >
              <label className="todo-label">
                <input
                  type="checkbox"
                  checked={todo.completed}
                  onChange={() => handleToggleTodo(todo.id)}
                />
                <span className="todo-title">{todo.title}</span>
              </label>
              <button
                type="button"
                className="delete-btn"
                onClick={() => handleDeleteTodo(todo.id)}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>

        {todos.length === 0 ? (
          <p className="empty-state">No todos yet. Add one above.</p>
        ) : null}
      </section>

      <section className="card" aria-labelledby="telemetry-heading">
        <h2 id="telemetry-heading">Telemetry Triggers</h2>
        <div className="actions-row">
          <button
            type="button"
            className="secondary"
            onClick={handleTriggerConsoleError}
          >
            Trigger console.error
          </button>
          <button
            type="button"
            className="danger"
            onClick={() => void handleTriggerFailedFetch()}
          >
            Trigger failed fetch
          </button>
        </div>
        <p
          className={`status-text status-${status.kind}`}
          role="status"
          data-testid="action-status"
        >
          {status.message}
        </p>
      </section>
    </main>
  );
}
