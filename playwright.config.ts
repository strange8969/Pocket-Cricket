import { defineConfig, devices } from '@playwright/test';

const PORT = 3123;
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  fullyParallel: true,
  workers: 6,
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure', ...devices['Desktop Chrome'] },
  webServer: { command: 'node server/index.ts', port: PORT, env: { PORT: String(PORT), BOT_DELAY_MS: '60' }, reuseExistingServer: false },
});
