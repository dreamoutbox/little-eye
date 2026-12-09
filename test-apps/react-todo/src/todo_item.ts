/**
 * Represents a single todo item in the React todo list.
 *
 * @example
 * const item: TodoItem = { id: 1, title: 'Verify replay', completed: false };
 */
export interface TodoItem {
  /** Unique numeric identifier for React keying and state updates. */
  id: number;
  /** Non-empty task description shown to the user. */
  title: string;
  /** Whether the todo has been marked completed. */
  completed: boolean;
}
