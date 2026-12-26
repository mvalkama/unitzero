import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'https' ? [basicSsl()] : [],
  build: { target: 'es2022', chunkSizeWarningLimit: 3000 },
  server: { port: mode === 'https' ? 8443 : 5173 },
  preview: { port: 8443 },
}));
