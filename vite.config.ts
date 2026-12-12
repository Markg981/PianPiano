import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Web MIDI richiede un contesto sicuro: localhost in sviluppo, HTTPS in produzione.
export default defineConfig({
  plugins: [react()],
  server: { host: 'localhost', port: 5173, strictPort: false },
  preview: { host: 'localhost', port: 4173 },
  build: { chunkSizeWarningLimit: 1800 },
  test: {
    environment: 'jsdom',
    setupFiles: ['tests/setup.ts'],
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    restoreMocks: true,
  },
});
