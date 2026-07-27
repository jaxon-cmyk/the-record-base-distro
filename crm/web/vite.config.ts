import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/crm/',
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
  server: {
    port: 5174,
    proxy: {
      '/api/crm': {
        target: 'http://127.0.0.1:8010',
        changeOrigin: true,
      },
    },
  },
});
