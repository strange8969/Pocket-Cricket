// The same browser tests, against the Cloudflare version running on this computer:
// the page from Pages, as people get it, with the matches in the Worker behind it.
import base from './playwright.config.ts';

const [WORKER, PAGES] = [3124, 3125];
const env = { WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' };
const server = (command: string, port: number) =>
  ({ command: `npx wrangler ${command} --port ${port}`, url: `http://localhost:${port}/healthz`, env, reuseExistingServer: false });

export default {
  ...base,
  outputDir: '.wrangler/test-results',
  use: { ...base.use, baseURL: `http://localhost:${PAGES}` },
  // On Cloudflare the two may share a name. Here they can't, so the Worker gets another one.
  webServer: [server('dev --name matches --var BOT_DELAY_MS:60', WORKER), server('pages dev --cwd pages --do GAME=Game@matches', PAGES)],
};
