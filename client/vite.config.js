import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const handleProxyErrors = (proxy) => {
  proxy.on('error', (err) => {
    const code = err?.code;
    if (code === 'ECONNRESET' || code === 'ECONNABORTED' || code === 'EPIPE') {
      return;
    }
    console.error('[vite-proxy]', err.message);
  });
};

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:5000',
        changeOrigin: true,
        configure: handleProxyErrors,
      },
      '/socket.io': {
        target: 'http://127.0.0.1:5000',
        ws: true,
        changeOrigin: true,
        configure: handleProxyErrors,
      },
    },
  },
});
