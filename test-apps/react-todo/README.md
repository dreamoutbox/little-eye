# react-todo

Vite + React + TypeScript todo application that imports `@little-eye/recorder` as an ESM package and sends trace batches to `http://localhost:3001/v1/trace`.

## Prerequisites

Build the local recorder package first so `@little-eye/recorder` has its `dist/` artifacts:

```bash
cd ../../frontend/recorder
npm ci
npm run build
```

## Installation and Running

```bash
npm install
npm run dev
```

Open `http://localhost:5174` in your browser.

## Verification Commands

```bash
npm run typecheck
npm run test
npm run build
```

## Manual Verification Flow

1. Add, toggle, and delete todos to generate rrweb DOM snapshots and mutations.
2. Submit a user ID in **Sign in / Identify** to call `recorder.identify(userId)`.
3. Click **Trigger console.error** to emit a captured console error event.
4. Click **Trigger failed fetch** to call `/api/nonexistent-endpoint` (HTTP 404) and emit a failed network event.
