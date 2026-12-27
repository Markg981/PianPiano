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
  webServer: {
    // In una sottocartella, come su GitHub Pages: gli indirizzi sbagliati si vedono subito.
    command: 'npm run build:only && npx vite preview --base /PianPiano/ --port 4174 --strictPort',
    url: 'http://localhost:4174/PianPiano/',
    timeout: 180_000,
    reuseExistingServer: false,
  },
});
