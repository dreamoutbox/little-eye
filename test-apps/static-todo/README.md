# static-todo

Plain HTML/CSS/vanilla JS todo application that loads the `@little-eye/recorder` IIFE bundle via `<script src="/recorder.global.js">` and sends trace batches to `http://localhost:3001/v1/trace`.

## Prerequisites

Build the local recorder package first so `frontend/recorder/dist/recorder.global.js` exists:

```bash
cd ../../frontend/recorder
npm ci
npm run build
```

## Running

```bash
npm run dev
```

Open `http://localhost:5175` in your browser (override port with `PORT=5175 npm run dev`).

## Manual Verification Flow

1. Add, toggle, and delete todos to generate rrweb DOM snapshots and mutations.
2. Submit a user ID in **Sign in / Identify** to call `recorder.identify(userId)`.
3. Click **Trigger console.error** to emit a captured console error event.
4. Click **Trigger failed fetch** to call `/api/nonexistent-endpoint` (HTTP 404) and emit a failed network event.
