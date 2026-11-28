import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Served by server/main.ts in middleware mode; there is no separate `vite` process.
export default defineConfig({
  root: import.meta.dirname,
  plugins: [react()],
});
