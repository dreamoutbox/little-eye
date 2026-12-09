import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const DASHBOARD_DEV_PORT = 5173;

export default defineConfig({
  plugins: [react()],
  server: {
    port: DASHBOARD_DEV_PORT,
  },
});
