# Pocket Cricket

A two-player cricket card game for the browser. Play a friend with a link, a stranger through quick match, or the computer. No accounts.

The name is set once, as `GAME_NAME` in `shared/rules.ts`. Check that the name is free before launch.

## Run it

Needs Node 24 or newer.

```sh
npm install
npm run build
npm start
```

Open http://localhost:3000. The server also prints an address that other devices on your Wi-Fi can use (Windows may ask you to allow Node through the firewall).

For development, `npm run dev` rebuilds as you edit. Open http://localhost:5173.

| Setting | Default | Meaning |
|---|---|---|
| `PORT` | 3000 | Port to listen on |
| `BOT_DELAY_MS` | 700 to 1600, random | How long the computer "thinks". The end-to-end tests shorten it |

## Test it

```sh
npm test            # rules, secrecy, bot and server
npm run test:e2e    # full matches in real browsers
npm run test:e2e:cloudflare    # the same, against the Cloudflare version
```

The browser tests need Playwright's Chromium: `npx playwright install chromium`.

## The how-to-play video

`npm run video` records it from the real game and writes three files:

- `client/src/media/how-to-play.mp4` and `how-to-play.jpg`, shown on the How to play screen
- `media/how-to-play-1080p.mp4`, for sharing

Make it again if the rules, the name or the match screens change. The spoken lines, which are also the captions, and the scenes are in `scripts/how-to-video.ts`. It takes about three minutes and needs:

- The voice, [Kokoro](https://github.com/hexgrad/kokoro): `npm install --no-save kokoro-js`. It runs on your computer. The first use downloads its model, about 325 MB. If it is installed in another folder, set `KOKORO_PATH` to that folder
- Playwright's Chromium: `npx playwright install chromium`
- [ffmpeg](https://ffmpeg.org) on the `PATH`, or its location in `FFMPEG_PATH`

## Rules

Everything about the rules is in `shared/rules.ts`: decks, results table, limits, clocks. These points are assumptions or hard-to-read card text, so check them against the printed sheet:

- No Ball scores 1 plus double the shot.
- Bye against a non-zero shot scores 1, and the shot doesn't count.
- A 0 is never out.
- A successful appeal scores the shot's runs.
- The chase stops once the target is reached.
- Equal scores are a tie.

`tests/engine.test.ts` holds its own copy of the results table, so change it there too.

## How it works

- `shared/engine.ts` is the whole match as a pure function: state and action in, new state out.
- `shared/view.ts` is the only way state reaches a player. It leaves out the opponent's hidden cards and the umpire's.
- `server/hub.ts` is what a connection may do. `server/app.ts` (Node) and `worker/index.ts` (Cloudflare) are thin layers around it.
- `server/` runs rooms, clocks, reconnects, quick match and the bot. The bot sees the same view a person would.
- `client/` draws what it is sent and sends back choices. `Stadium.tsx` is the ground behind every screen, and `HowToPlay.tsx` reads its numbers from the rules.

Matches live in memory, so restarting the server ends them.

## Deploy it

### Cloudflare

Needs a Cloudflare account. The game is in two parts, both called `pocket-cricket`:

- a **Pages** project (`pages/`), which serves the page at a `pages.dev` address. Share this one: from some networks in India the `workers.dev` address is very slow
- a **Worker** (`wrangler.jsonc`, `worker/`), which runs the matches and also has its own `workers.dev` address

Deploy the Worker first, because the Pages project uses it. `npm run deploy` does both in order.

Every push to `master` on GitHub is built by Cloudflare. The connection is in the Cloudflare dashboard, in the Worker's build settings. For a push to update both parts, the deploy command there must be `npm run release`, and the build token needs the "Cloudflare Pages: Edit" permission. It doesn't run the tests, so run them before you push.

To try the Cloudflare version on this computer, or deploy from here without a push:

```sh
npm run dev:cloudflare
npx wrangler login        # once, opens the browser
npm run deploy
```

- All matches live in the memory of one Durable Object, so deploying again ends them. Cloudflare can restart it too, though rarely.
- That object is asked to run in Asia (`worker/site.ts`). Players far from there will notice a longer delay.
- The object is kept awake while anyone is connected or a match is waiting for its players, and that time counts towards the daily free limit.

### Anywhere else

Any host that runs a long-lived Node process with WebSockets will do:

- Build command: `npm ci && npm run build` (the build tools are dev dependencies, so install them)
- Start command: `npm start`
- Health check: `/healthz`
- Run exactly **one** instance. Rooms are not shared between instances.
- Serve it over HTTPS. The page then uses a secure connection by itself, and "Copy link" and "Share" work best there.
