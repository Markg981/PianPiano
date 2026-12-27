import { defineConfig, devices } from '@playwright/test';

/**
 * Prove nel browser sull'app costruita: `npm run test:e2e` (la prima volta serve
 * `npx playwright install chromium`). Per usare il Chrome già installato: PW_CHANNEL=chrome.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:4174/PianPiano/',
    locale: 'it-IT',
    permissions: ['midi'],
    trace: 'retain-on-failure',
    ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}),
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}) } }],
  webServer: [
    {
      // Il servizio degli account in miniatura (vedi tests/e2e/supabase-server.ts).
      command: 'npx vite-node tests/e2e/supabase-server.ts',
      url: 'http://localhost:54329/prove/pronto',
      timeout: 60_000,
      reuseExistingServer: false,
    },
    {
      // In una sottocartella, come su GitHub Pages: gli indirizzi sbagliati si vedono subito.
      command: 'npm run build:only -- --outDir dist-e2e && npx vite preview --outDir dist-e2e --base /PianPiano/ --port 4174 --strictPort',
      url: 'http://localhost:4174/PianPiano/',
      timeout: 180_000,
      reuseExistingServer: false,
      env: { VITE_SUPABASE_URL: 'http://localhost:54329', VITE_SUPABASE_KEY: 'chiave-di-prova', VITE_ACCOUNT_OWNER: 'Prova', VITE_ACCOUNT_CONTACT: 'prova@esempio.it' },
    },
  ],
});
