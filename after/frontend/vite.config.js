import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    host: '127.0.0.1',
    port: 5172,
    strictPort: true,
    proxy: {
      '/api': {
        target: process.env.API_URL ?? 'http://127.0.0.1:3102',
        // The reset endpoint checks the browser origin against the original Host.
        changeOrigin: false,
      },
    },
  },
});
