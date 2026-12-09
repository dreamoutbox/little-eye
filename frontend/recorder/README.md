# `@little-eye/recorder`

Framework-agnostic browser session recorder built on `rrweb`. Captures DOM snapshots, incremental mutations, user interactions, `console.*` logs, and `fetch`/`XMLHttpRequest` calls on a single timeline, and batches them to `ingest-server`.

## Installation

```bash
npm install @little-eye/recorder
```

## Usage

### 1. ESM / Bundler Import (React, Vue, Vite, etc.)

```ts
import { TraceRecorder } from '@little-eye/recorder';

const recorder = TraceRecorder.init({
  endpoint: 'http://localhost:3001',
  flushIntervalMs: 5000,
  maxBatchSize: 50,
  captureConsole: true,
  captureNetwork: true,
  rrwebOptions: {
    maskAllInputs: true,
  },
}).start();

// After the user logs in:
await recorder.identify('user-123');

// Optional teardown:
recorder.stop();
```

### 2. Script Tag (`<script src="recorder.global.js">`)

Copy or serve `dist/recorder.global.js` as a static asset:

```html
<script src="recorder.global.js"></script>
<script>
  const recorder = window.TraceRecorder.init({
    endpoint: 'http://localhost:3001',
  }).start();

  // Later, once user identity is known:
  recorder.identify('user-123');
</script>
```

## Identity & Session Semantics

- `anon_id`: Random UUID v4 generated on first load and persisted in `localStorage` (`little_eye_anon_id`), surviving across tabs and reloads.
- `session_id`: Random UUID v4 generated per tab and persisted in `sessionStorage` (`little_eye_session_id`), continuing across page reloads in the same tab.
- `identify(userId)`: Sets `user_id` in memory for all subsequent `/v1/trace` batches and immediately posts an alias record to `/v1/identify`.

## Configuration

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `endpoint` | `string` | required | Base URL (e.g. `http://localhost:3001`) or full `/v1/trace` URL |
| `flushIntervalMs` | `number` | `5000` | Periodic flush interval in milliseconds |
| `maxBatchSize` | `number` | `50` | Buffered event count threshold for immediate flush |
| `captureConsole` | `boolean` | `true` | Intercept `console.log`/`info`/`warn`/`error`/`debug` |
| `captureNetwork` | `boolean` | `true` | Intercept `fetch` and `XMLHttpRequest` |
| `rrwebOptions` | `object` | `undefined` | Passthrough options forwarded to `rrweb.record()` (excluding `emit`) |

## Scripts

```bash
npm run typecheck
npm run test
npm run build
```
