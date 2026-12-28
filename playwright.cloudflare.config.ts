// The same browser tests, against the Cloudflare version running on this computer.
import base from './playwright.config.ts';

const PORT = 3124;
export default {
  ...base,
  outputDir: '.wrangler/test-results',
  use: { ...base.use, baseURL: `http://localhost:${PORT}` },
  webServer: {
    command: `npx wrangler dev --port ${PORT} --var BOT_DELAY_MS:60`,
    url: `http://localhost:${PORT}/healthz`,
    env: { WRANGLER_SEND_METRICS: 'false' },
    reuseExistingServer: false,
  },
};
