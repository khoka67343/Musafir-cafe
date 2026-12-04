import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // The order server (server/index.js) answers /api; see `npm run dev`.
    proxy: { '/api': { target: 'http://localhost:8787', changeOrigin: false } },
  },
});
