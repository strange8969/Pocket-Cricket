// The game on Cloudflare. Files come from the build; matches live in the memory of one Durable Object.
import { DurableObject } from 'cloudflare:workers';
import { Hub, botDelay } from '../server/hub.ts';
import { site, type Env } from './site.ts';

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

export default site;
