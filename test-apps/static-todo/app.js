const DEFAULT_INGEST_ENDPOINT = 'http://localhost:3001/v1/trace';
const FAILED_FETCH_PATH = '/api/nonexistent-endpoint';
const CONSOLE_ERROR_MESSAGE = 'Deliberate static-todo error';
const CONSOLE_ERROR_SOURCE = 'static-todo';
const ANONYMOUS_USER_LABEL = 'Anonymous';

/**
 * Resolves the ingest endpoint from container runtime config, falling back to local dev default.
 *
 * @returns Non-empty ingest endpoint URL or path.
 * @example
 * const endpoint = resolveIngestEndpoint();
 */
function resolveIngestEndpoint() {
  const configured = window.__LITTLE_EYE_CONFIG__ && window.__LITTLE_EYE_CONFIG__.ingestEndpoint;
  const trimmed = typeof configured === 'string' ? configured.trim() : '';
  return trimmed.length > 0 ? trimmed : DEFAULT_INGEST_ENDPOINT;
}

/** @type {{ id: number; title: string; completed: boolean }[]} */
let todos = [];
let nextTodoId = 1;

const recorder = initRecorder();

/**
 * Initializes the global IIFE `TraceRecorder` if loaded on `window`.
 *
 * @returns Active recorder instance or `null` if global script is missing.
 * @example
 * const recorder = initRecorder();
 */
function initRecorder() {
  if (!window.TraceRecorder || typeof window.TraceRecorder.init !== 'function') {
    return null;
  }
  return window.TraceRecorder.init({ endpoint: resolveIngestEndpoint() }).start();
}

/**
 * Updates the visible telemetry status banner with a short message.
 *
 * @param message - Human-readable status text describing the last action.
 * @example
 * setStatus('Triggered console.error');
 */
function setStatus(message) {
  const statusEl = document.getElementById('action-status');
  if (statusEl) {
    statusEl.textContent = message;
  }
}

/**
 * Renders the current user ID, session ID, and anonymous ID into the header.
 *
 * @param userId - Active identified user ID or `null` when anonymous.
 * @example
 * renderIdentity('user-123');
 */
function renderIdentity(userId) {
  const userEl = document.getElementById('current-user');
  const sessionEl = document.getElementById('session-id');
  const anonEl = document.getElementById('anon-id');

  if (userEl) {
    userEl.textContent = userId || ANONYMOUS_USER_LABEL;
  }
  if (sessionEl && recorder) {
    sessionEl.textContent = recorder.getSessionId();
  }
  if (anonEl && recorder) {
    anonEl.textContent = recorder.getAnonId();
  }
}

/**
 * Creates a DOM list item node representing a single todo entry.
 *
 * @param todo - Todo record to render.
 * @returns Constructed `<li>` element wired with toggle and delete handlers.
 * @example
 * const li = createTodoElement({ id: 1, title: 'Write tests', completed: false });
 */
function createTodoElement(todo) {
  const item = document.createElement('li');
  item.className = todo.completed ? 'todo-item completed' : 'todo-item';

  const label = document.createElement('label');
  label.className = 'todo-label';

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = todo.completed;
  checkbox.addEventListener('change', () => {
    toggleTodo(todo.id);
  });

  const title = document.createElement('span');
  title.className = 'todo-title';
  title.textContent = todo.title;

  label.append(checkbox, title);

  const deleteButton = document.createElement('button');
  deleteButton.type = 'button';
  deleteButton.className = 'delete-btn';
  deleteButton.textContent = 'Delete';
  deleteButton.addEventListener('click', () => {
    deleteTodo(todo.id);
  });

  item.append(label, deleteButton);
  return item;
}

/**
 * Re-renders the todo list and toggles the empty-state notice.
 *
 * @example
 * renderTodos();
 */
function renderTodos() {
  const listEl = document.getElementById('todo-list');
  const emptyEl = document.getElementById('empty-state');
  if (!listEl) {
    return;
  }

  listEl.replaceChildren(...todos.map((todo) => createTodoElement(todo)));
  if (emptyEl) {
    emptyEl.hidden = todos.length > 0;
  }
}

/**
 * Adds a new non-empty todo item and refreshes the list.
 *
 * @param rawTitle - Unvalidated todo text submitted by the user.
 * @example
 * addTodo('Buy milk');
 */
function addTodo(rawTitle) {
  const title = rawTitle.trim();
  if (!title) {
    return;
  }
  todos = [...todos, { id: nextTodoId, title, completed: false }];
  nextTodoId += 1;
  renderTodos();
}

/**
 * Toggles the completed flag of the todo matching `todoId`.
 *
 * @param todoId - Numeric identifier of the todo to toggle.
 * @example
 * toggleTodo(1);
 */
function toggleTodo(todoId) {
  todos = todos.map((todo) =>
    todo.id === todoId ? { ...todo, completed: !todo.completed } : todo,
  );
  renderTodos();
}

/**
 * Removes the todo matching `todoId` from state and refreshes the list.
 *
 * @param todoId - Numeric identifier of the todo to remove.
 * @example
 * deleteTodo(1);
 */
function deleteTodo(todoId) {
  todos = todos.filter((todo) => todo.id !== todoId);
  renderTodos();
}

/**
 * Associates the active trace session with the entered user ID via `recorder.identify()`.
 *
 * @param rawUserId - User ID string entered in the identify form.
 * @returns Resolves after the identity label and recorder state are updated.
 * @example
 * await handleIdentify('user-123');
 */
async function handleIdentify(rawUserId) {
  const userId = rawUserId.trim();
  if (!userId) {
    setStatus('Enter a non-empty user ID to identify.');
    return;
  }
  if (recorder) {
    await recorder.identify(userId);
  }
  renderIdentity(userId);
  setStatus(`Identified session as ${userId}`);
}

/**
 * Emits a deliberate `console.error` event for trace verification.
 *
 * @example
 * triggerConsoleError();
 */
function triggerConsoleError() {
  console.error(CONSOLE_ERROR_MESSAGE, { source: CONSOLE_ERROR_SOURCE });
  setStatus(`Logged console.error: ${CONSOLE_ERROR_MESSAGE}`);
}

/**
 * Issues a same-origin fetch to a non-existent `/api/*` endpoint that responds with HTTP 404.
 *
 * @returns Resolves once the failed fetch completes.
 * @example
 * await triggerFailedFetch();
 */
async function triggerFailedFetch() {
  const url = `${window.location.origin}${FAILED_FETCH_PATH}`;
  try {
    const response = await fetch(url);
    setStatus(`Fetch ${url} returned HTTP ${response.status}`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'network error';
    setStatus(`Fetch ${url} failed: ${detail}`);
  }
}

/**
 * Attaches DOM event listeners and initializes the rendered UI on page load.
 *
 * @example
 * bootstrap();
 */
function bootstrap() {
  const identifyForm = document.getElementById('identify-form');
  const userIdInput = document.getElementById('user-id-input');
  const todoForm = document.getElementById('todo-form');
  const todoInput = document.getElementById('todo-input');
  const consoleErrorBtn = document.getElementById('trigger-console-error');
  const failedFetchBtn = document.getElementById('trigger-failed-fetch');

  identifyForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    const rawUserId = userIdInput instanceof HTMLInputElement ? userIdInput.value : '';
    void handleIdentify(rawUserId);
  });

  todoForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!(todoInput instanceof HTMLInputElement)) {
      return;
    }
    addTodo(todoInput.value);
    todoInput.value = '';
    todoInput.focus();
  });

  consoleErrorBtn?.addEventListener('click', () => {
    triggerConsoleError();
  });

  failedFetchBtn?.addEventListener('click', () => {
    void triggerFailedFetch();
  });

  renderIdentity(null);
  renderTodos();
}

bootstrap();
