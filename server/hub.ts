// What a connection may do, whichever server it arrives through: Node (app.ts) or Cloudflare (worker/index.ts).
import { clientMessage, type ServerMessage } from '../shared/protocol.ts';
import { QuickMatch } from './matchmaking.ts';
import { Rooms, TIMINGS, fail, type Conn, type Timings } from './rooms.ts';

export const MAX_MESSAGE = 2048;
const MAX_CONNECTIONS = 10_000;
const PING_EVERY = 15_000;
/** Messages allowed in a burst, and refilled per second. */
export const BURST = 30;
const PER_SECOND = 10;

/** The server's end of a WebSocket. */
export interface Socket {
  send(text: string): void;
  close(code: number, reason?: string): void;
  /** Drops a connection that no longer answers. */
  terminate(): void;
}

/** What the server must pass on from the player's end. */
export interface Link {
  /** null for a binary message, which the game never sends. */
  message(text: string | null): void;
  closed(): void;
}

/** BOT_DELAY_MS as timings: how long the computer "thinks". The end-to-end tests shorten it. */
export function botDelay(setting: string | undefined): Partial<Timings> {
  const ms = Number(setting);
  return ms > 0 ? { botMin: ms, botMax: ms } : {};
}

export class Hub {
  readonly rooms: Rooms;
  private readonly quick: QuickMatch;
  private readonly burst: number;
  private readonly pingEvery: number;
  /** Everyone connected, and whether they have been heard from since the last ping. */
  private readonly heard = new Map<Link, { socket: Socket; alive: boolean }>();
  private pinger: ReturnType<typeof setInterval> | undefined;

  constructor(timings: Partial<Timings> = {}, burst = BURST, pingEvery = PING_EVERY) {
    this.rooms = new Rooms({ ...TIMINGS, ...timings });
    this.quick = new QuickMatch(this.rooms);
    this.burst = burst;
    this.pingEvery = pingEvery;
  }

  /** Someone is connected, or has a match to come back to. */
  get busy(): boolean {
    return this.heard.size > 0 || this.rooms.byCode.size > 0;
  }

  connect(socket: Socket): Link {
    const conn: Conn = {
      room: null,
      seat: 0,
      send: (message: ServerMessage) => socket.send(JSON.stringify(message)),
    };
    let tokens = this.burst;
    let last = Date.now();
    const link: Link = {
      message: (text) => {
        const state = this.heard.get(link);
        if (!state) return; // closed by us, with messages still on their way
        state.alive = true;
        const now = Date.now();
        tokens = Math.min(this.burst, tokens + ((now - last) / 1000) * PER_SECOND);
        last = now;
        if (--tokens < 0) return this.shut(link, socket, 1008, 'Too many messages');
        if (text && text.length > MAX_MESSAGE) return this.shut(link, socket, 1009, 'Message too long');
        this.receive(conn, text);
      },
      closed: () => {
        if (!this.heard.delete(link)) return;
        if (this.heard.size === 0) this.stopPinging();
        this.quick.remove(conn);
        this.rooms.drop(conn);
      },
    };
    if (this.heard.size >= MAX_CONNECTIONS) {
      socket.close(1013);
      return link;
    }
    this.heard.set(link, { socket, alive: true });
    this.pinger ??= setInterval(() => this.ping(), this.pingEvery);
    return link;
  }

  close() {
    this.stopPinging();
    this.rooms.close();
  }

  private shut(link: Link, socket: Socket, code: number, reason: string) {
    socket.close(code, reason);
    link.closed();
  }

  /** Finds connections that died without saying so, such as a phone losing signal. */
  private ping() {
    for (const [link, state] of [...this.heard]) {
      if (state.alive) {
        state.alive = false;
        state.socket.send(JSON.stringify({ t: 'ping' } satisfies ServerMessage));
      } else {
        state.socket.terminate();
        link.closed();
      }
    }
  }

  private stopPinging() {
    clearInterval(this.pinger);
    this.pinger = undefined;
  }

  private receive(conn: Conn, text: string | null) {
    const { rooms, quick } = this;
    let json: unknown;
    try {
      json = text === null ? null : JSON.parse(text);
    } catch {
      json = null;
    }
    const parsed = clientMessage.safeParse(json);
    if (!parsed.success) {
      const badCode = (json as { t?: unknown } | null)?.t === 'join';
      return badCode
        ? fail(conn, 'no-room', 'That is not a match code. Codes have 6 letters and numbers.')
        : fail(conn, 'bad-message', 'The server did not understand that.');
    }
    const m = parsed.data;
    switch (m.t) {
      case 'pong': return;
      case 'act': return rooms.act(conn, m.step, m.action);
      case 'rematch': return rooms.rematch(conn);
      case 'leave': return rooms.leave(conn);
      case 'cancelQuick':
        quick.remove(conn);
        if (!conn.room) conn.send({ t: 'idle' });
        return;
    }
    if (conn.room) return fail(conn, 'illegal', 'You are already in a match.');
    if (m.t === 'quick') return quick.add(conn, m.name);
    quick.remove(conn);
    switch (m.t) {
      case 'create': return rooms.createPrivate(conn, m.name);
      case 'join': return rooms.join(conn, m.name, m.code);
      case 'bot': return rooms.createBot(conn, m.name);
      case 'resume': return rooms.resume(conn, m.token, m.soft);
    }
  }
}
