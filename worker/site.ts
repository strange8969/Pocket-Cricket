// Answers requests on Cloudflare, for both addresses: workers.dev (index.ts) and pages.dev (pages/functions).
import { rangeOf } from '../server/web.ts';
import type { Game } from './index.ts';

export interface Env {
  ASSETS: Fetcher;
  GAME: DurableObjectNamespace<Game>;
  BOT_DELAY_MS?: string;
}

/** iPhones only play video that can be sent in parts, which Cloudflare's own file serving doesn't promise. */
async function video(request: Request, env: Env): Promise<Response> {
  const whole = await env.ASSETS.fetch(new Request(request.url, { method: request.method }));
  if (!whole.ok) return whole;
  const headers = new Headers(whole.headers);
  headers.set('Accept-Ranges', 'bytes');
  const wanted = request.method === 'GET' && !request.headers.has('If-Range') ? request.headers.get('Range') : null;
  if (!wanted) return new Response(whole.body, { status: whole.status, headers });
  const bytes = await whole.arrayBuffer();
  const range = rangeOf(wanted, bytes.byteLength);
  if (range === null) return new Response(bytes, { headers });
  if (range === 'bad') return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${bytes.byteLength}` } });
  headers.set('Content-Range', `bytes ${range.start}-${range.end}/${bytes.byteLength}`);
  headers.delete('Content-Length');
  return new Response(bytes.slice(range.start, range.end + 1), { status: 206, headers });
}

/** Only the paths in ROUTES, and those with no file, come here. */
export const site = {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket only', { status: 426 });
      // Asia is where the first players are. The hint only counts when the object is first made.
      return env.GAME.getByName('matches', { locationHint: 'apac' }).fetch(request);
    }
    if (url.pathname === '/healthz') return new Response('ok');
    if (url.pathname.endsWith('.mp4')) return video(request, env);
    // The page handles its own routes, so "/r/CODE" gets the page too.
    if (/^\/r\/[^/]*\/?$/.test(url.pathname)) return env.ASSETS.fetch(new Request(new URL('/', url), request));
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
