// The game on Cloudflare. Files come from the build; matches live in the memory of one Durable Object.
import { DurableObject } from 'cloudflare:workers';
import { Hub, botDelay } from '../server/hub.ts';
import { rangeOf } from '../server/web.ts';

interface Env {
  ASSETS: Fetcher;
  GAME: DurableObjectNamespace<Game>;
  BOT_DELAY_MS?: string;
}

/** Cloudflare may drop an object from memory after about a minute without events. This is well inside that. */
const STAY_AWAKE_MS = 30_000;

/** Every room is in this one object, just as every room is in one Node process. */
export class Game extends DurableObject<Env> {
  private readonly hub: Hub;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.hub = new Hub(botDelay(env.BOT_DELAY_MS));
  }

  override async fetch(): Promise<Response> {
    const { 0: theirs, 1: ours } = new WebSocketPair();
    ours.accept();
    const link = this.hub.connect({
      send: (text) => { if (ours.readyState === WebSocket.OPEN) ours.send(text); },
      close: (code, reason) => ours.close(code, reason),
      terminate: () => ours.close(1001, 'No answer'),
    });
    ours.addEventListener('message', ({ data }) => link.message(typeof data === 'string' ? data : null));
    ours.addEventListener('close', () => link.closed());
    ours.addEventListener('error', () => link.closed());
    if (await this.ctx.storage.getAlarm() === null) await this.stayAwake();
    return new Response(null, { status: 101, webSocket: theirs });
  }

  /** Keeps matches while both players are away, such as someone sending the invite from another app. */
  override async alarm() {
    if (this.hub.busy) await this.stayAwake();
  }

  private stayAwake() {
    return this.ctx.storage.setAlarm(Date.now() + STAY_AWAKE_MS);
  }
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

/** Only the paths listed under run_worker_first in wrangler.jsonc, and those with no file, come here. */
export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket only', { status: 426 });
      return env.GAME.getByName('game').fetch(request);
    }
    if (url.pathname === '/healthz') return new Response('ok');
    if (url.pathname.endsWith('.mp4')) return video(request, env);
    // The page handles its own routes, so "/r/CODE" gets the page too.
    if (/^\/r\/[^/]*\/?$/.test(url.pathname)) return env.ASSETS.fetch(new Request(new URL('/', url), request));
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
