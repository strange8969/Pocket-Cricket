import { existsSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import type { Action } from '../shared/engine.ts';
import type { ClientMessage, RoomView, ServerMessage } from '../shared/protocol.ts';
import type { MatchView } from '../shared/view.ts';
import { createGameServer } from '../server/app.ts';
import type { Timings } from '../server/rooms.ts';

/** Message allowance for whole matches played at machine speed. */
const SCRIPTED = 1000;

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const fn of cleanup.splice(0).reverse()) await fn();
});

class Client {
  readonly inbox: ServerMessage[] = [];
  room: RoomView | null = null;
  token = '';
  closed: number | null = null;
  readonly ws: WebSocket;
  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.ws.on('message', (d) => {
      const m = JSON.parse(String(d)) as ServerMessage;
      this.inbox.push(m);
      if (m.t === 'room') this.room = m.room;
      if (m.t === 'seat') this.token = m.token;
    });
    this.ws.on('close', (code) => { this.closed = code; });
  }
  send(m: ClientMessage) { this.ws.send(JSON.stringify(m)); }
  get match(): MatchView { return this.room!.match!; }
  act(action: Action) { this.send({ t: 'act', step: this.match.step, action }); }
  errors() { return this.inbox.filter((m) => m.t === 'error'); }
  has(t: ServerMessage['t']) { return this.inbox.some((m) => m.t === t); }
}

const until = (check: () => unknown, timeout = 3000) =>
  expect.poll(() => Boolean(check()), { timeout, interval: 5 }).toBe(true);

async function setup(timings: Partial<Timings> = {}, burst?: number, pingEvery?: number) {
  const server = createGameServer(timings, burst, pingEvery);
  await new Promise<void>((done) => server.http.listen(0, '127.0.0.1', done));
  cleanup.push(() => server.close());
  const base = `127.0.0.1:${(server.http.address() as AddressInfo).port}`;
  const connect = async () => {
    const c = new Client(`ws://${base}/ws`);
    await until(() => c.ws.readyState === WebSocket.OPEN);
    return c;
  };
  return { server, base, connect };
}

async function pair(timings: Partial<Timings> = {}, burst?: number) {
  const ctx = await setup(timings, burst);
  const [a, b] = await Promise.all([ctx.connect(), ctx.connect()]);
  a.send({ t: 'create', name: 'Asha' });
  await until(() => a.room);
  b.send({ t: 'join', name: 'Ben', code: a.room!.code.toLowerCase() });
  await until(() => a.room?.match && b.room?.match);
  return { ...ctx, a, b };
}

/** The simplest legal move. */
function simple(v: MatchView): Action {
  switch (v.phase) {
    case 'toss': return { type: 'call', side: 'heads' };
    case 'choice': return { type: 'choose', role: 'bat' };
    case 'over': return { type: 'over', cards: v.deck.slice(0, 6) };
    case 'ball': return { type: 'play', card: v.over![0]! };
    case 'appeal': return { type: 'appeal', accept: true };
    case 'umpire': return { type: 'pick', index: 0 };
    default: return { type: 'ready' };
  }
}

async function playUntil(clients: Client[], done: (v: MatchView) => boolean) {
  const acted = new Map<Client, number>();
  await until(() => {
    if (clients.every((c) => done(c.match))) return true;
    for (const c of clients) {
      if (!done(c.match) && c.match.yourMove && acted.get(c) !== c.match.step) {
        acted.set(c, c.match.step);
        c.act(simple(c.match));
      }
    }
    return false;
  }, 15_000);
}

describe('private rooms', () => {
  it('plays a full match and a rematch, keeping a tally', async () => {
    const { a, b } = await pair({}, SCRIPTED);
    await playUntil([a, b], (v) => v.phase === 'result');
    expect(a.match.result).toEqual(b.match.result);
    expect(a.errors()).toEqual([]);
    const { wins, ties } = a.room!;
    expect(wins[0] + wins[1] + ties).toBe(1);
    a.send({ t: 'rematch' });
    await until(() => b.room!.players[0].wantsRematch);
    b.send({ t: 'rematch' });
    await until(() => a.match.phase === 'toss' && b.match.phase === 'toss');
    expect(a.room!.wins).toEqual(wins);
  }, 20_000);

  it('turns away a third player and unknown codes', async () => {
    const { a, connect } = await pair();
    const c = await connect();
    c.send({ t: 'join', name: 'Cy', code: a.room!.code });
    c.send({ t: 'join', name: 'Cy', code: 'ZZZZZZ' });
    c.send({ t: 'join', name: 'Cy', code: 'nope' });
    await until(() => c.errors().length === 3);
    expect(c.errors().map((e) => e.t === 'error' && e.code)).toEqual(['room-full', 'no-room', 'no-room']);
  });

  it('cleans up names', async () => {
    const { connect } = await setup();
    const [a, b] = await Promise.all([connect(), connect()]);
    a.send({ t: 'create', name: '  \u202eA very   long name indeed ' });
    b.send({ t: 'create', name: '\u0000 ' });
    await until(() => a.room && b.room);
    expect(a.room!.players[0].name).toBe('A very long name');
    expect(b.room!.players[0].name).toBe('Player');
  });
});

describe('bad messages', () => {
  it('rejects illegal, duplicate, stale and out-of-turn moves', async () => {
    const { a, b } = await pair();
    const waiting = a.match.yourMove ? b : a;
    waiting.act({ type: 'call', side: 'heads' });
    await until(() => waiting.errors().length === 1);

    await playUntil([a, b], (v) => v.phase === 'over');
    const already = a.errors().length;
    a.act({ type: 'over', cards: Array(6).fill(a.match.deck.at(-1)!) as never });
    await until(() => a.errors().length > already);
    expect(a.match.over).toBeNull();

    await playUntil([a, b], (v) => v.phase === 'ball');
    const step = a.match.step;
    const [first, second] = a.match.over!;
    const before = a.errors().length;
    a.send({ t: 'act', step, action: { type: 'play', card: first! } });
    a.send({ t: 'act', step, action: { type: 'play', card: second! } });
    await until(() => a.errors().length === before + 1);
    expect(a.match.picked).toBe(first);
    b.act(simple(b.match));
    await until(() => a.match.step > step);
    a.send({ t: 'act', step, action: { type: 'play', card: second! } }); // stale
    await new Promise((r) => setTimeout(r, 50));
    expect(a.match.picked).toBeNull();
  });

  it('survives junk and closes on floods and oversized messages', async () => {
    const { connect } = await setup();
    const [junk, flood, big] = await Promise.all([connect(), connect(), connect()]);
    junk.ws.send('{');
    junk.ws.send('null');
    junk.ws.send(JSON.stringify({ t: 'act', step: 1, action: { type: 'play', card: 5 } }));
    junk.ws.send(JSON.stringify({ t: 'create', name: 'x', extra: 1 }));
    junk.send({ t: 'act', step: 1, action: { type: 'ready' } });
    await until(() => junk.errors().length === 5);
    for (let i = 0; i < 60; i++) flood.ws.send('{}');
    big.ws.send('x'.repeat(5000));
    await until(() => flood.closed === 1008 && big.closed === 1009);
    expect(junk.closed).toBeNull();
  });
});

describe('secrecy on the wire', () => {
  it('tells the opponent nothing about a locked card or over', async () => {
    const { a, b } = await pair();
    await playUntil([a, b], (v) => v.phase === 'over');
    const check = async (action: Action) => {
      const before = structuredClone(b.match);
      const n = b.inbox.length;
      a.act(action);
      await until(() => b.inbox.length > n);
      expect(b.match).toEqual({ ...before, theirMove: false });
    };
    await check(simple(a.match));
    b.act(simple(b.match));
    await until(() => a.match.phase === 'ball' && b.match.phase === 'ball');
    await check(simple(a.match));
  });
});

describe('clocks', () => {
  it('plays for people who never move, to the end', async () => {
    const { a, b } = await pair({ over: 10, ball: 10, short: 10, break: 10 });
    await until(() => a.match.phase === 'result' && b.match.phase === 'result', 10_000);
    expect(a.match.result!.by).not.toBe('forfeit');
  }, 15_000);

  it('does not restart when the other player locks in', async () => {
    const { a, b } = await pair();
    await playUntil([a, b], (v) => v.phase === 'over');
    const before = a.room!.msLeft!;
    await new Promise((r) => setTimeout(r, 60));
    b.act(simple(b.match));
    await until(() => !a.match.theirMove);
    expect(a.room!.msLeft!).toBeLessThan(before - 40);
  });
});

describe('leaving and coming back', () => {
  it('restores the seat with its cards', async () => {
    const { a, b, connect } = await pair();
    await playUntil([a, b], (v) => v.phase === 'ball');
    a.act(simple(a.match));
    await until(() => a.match.picked !== null);
    const before = a.match;
    a.ws.close();
    await until(() => !b.room!.players[0].connected);
    expect(b.room!.players[0].awayMs).toBeGreaterThan(0);
    const again = await connect();
    again.send({ t: 'resume', token: a.token, soft: false });
    await until(() => again.room);
    expect(again.match).toEqual(before);
    await until(() => b.room!.players[0].connected);
  });

  it('forfeits after being away too long, but not before', async () => {
    const { a, b, connect } = await pair({ away: 250 });
    a.ws.close();
    await until(() => !b.room!.players[0].connected);
    const again = await connect();
    again.send({ t: 'resume', token: a.token, soft: false });
    await until(() => again.room);
    await new Promise((r) => setTimeout(r, 350));
    expect(b.match.phase).not.toBe('result');
    again.ws.close();
    await until(() => b.match.phase === 'result');
    expect(b.match.result).toEqual({ winner: 1, by: 'forfeit', margin: 0 });
    expect(b.room!.wins).toEqual([0, 1]);
  });

  it('forfeits at once when a player leaves', async () => {
    const { a, b } = await pair();
    b.send({ t: 'leave' });
    await until(() => a.match.phase === 'result' && b.has('idle'));
    expect(a.match.result!.winner).toBe(0);
    expect(a.room!.players[1]!.left).toBe(true);
  });

  it('moves the seat to the newest tab, unless asked softly', async () => {
    const { a, connect } = await pair();
    const soft = await connect();
    soft.send({ t: 'resume', token: a.token, soft: true });
    await until(() => soft.has('gone'));
    const hard = await connect();
    hard.send({ t: 'resume', token: a.token, soft: false });
    await until(() => hard.room && a.has('replaced'));
    a.act(simple(a.match)); // the old tab no longer has a seat
    await until(() => a.errors().length === 1);
  });

  it('drops a connection that stops answering, and keeps one that does', async () => {
    const { connect } = await setup({}, undefined, 60);
    const [quiet, awake] = await Promise.all([connect(), connect()]);
    awake.ws.on('message', (d) => { if (JSON.parse(String(d)).t === 'ping') awake.send({ t: 'pong' }); });
    quiet.send({ t: 'create', name: 'Quiet' });
    awake.send({ t: 'create', name: 'Awake' });
    await until(() => quiet.closed !== null);
    await new Promise((r) => setTimeout(r, 200));
    expect(awake.closed).toBeNull();
  });

  it('frees rooms nobody is using', async () => {
    const { a, b, server } = await pair({ away: 20, idle: 40 });
    a.ws.close();
    b.ws.close();
    await until(() => server.rooms.byCode.size === 0 && server.rooms.byToken.size === 0);
  });
});

describe('quick match', () => {
  it('pairs the first two waiting and skips people who left', async () => {
    const { connect } = await setup();
    const [a, b, c, d] = await Promise.all([connect(), connect(), connect(), connect()]);
    a.send({ t: 'quick', name: 'A' });
    await until(() => a.has('queued'));
    a.send({ t: 'cancelQuick' });
    await until(() => a.has('idle'));
    b.send({ t: 'quick', name: 'B' });
    await until(() => b.has('queued'));
    b.ws.close();
    await new Promise((r) => setTimeout(r, 50));
    c.send({ t: 'quick', name: 'C' });
    await until(() => c.has('queued'));
    d.send({ t: 'quick', name: 'D' });
    await until(() => c.room && d.room);
    expect(c.room!.players.map((p) => p!.name)).toEqual(['C', 'D']);
    expect(a.room).toBeNull();
  });
});

describe('computer player', () => {
  it('plays a full match without a clock, then a rematch', async () => {
    const { connect } = await setup({ botMin: 1, botMax: 2 }, SCRIPTED);
    const a = await connect();
    a.send({ t: 'bot', name: 'Asha' });
    await until(() => a.room?.match);
    expect(a.room!.msLeft).toBeNull();
    await playUntil([a], (v) => v.phase === 'result');
    a.send({ t: 'rematch' });
    await until(() => a.match.phase !== 'result');
  }, 20_000);
});

describe('web server', () => {
  it.skipIf(!existsSync('dist/ball.svg'))('sends the parts of a file that are asked for, so video plays on iPhones', async () => {
    const { base } = await setup();
    const url = `http://${base}/ball.svg`;
    const whole = await fetch(url);
    const text = await whole.text();
    const size = text.length;
    expect(whole.status).toBe(200);
    expect(whole.headers.get('accept-ranges')).toBe('bytes');
    for (const [range, start, end] of [
      ['bytes=0-1', 0, 1], ['bytes=10-', 10, size - 1], ['bytes=-5', size - 5, size - 1],
      ['bytes=4-999999', 4, size - 1], ['bytes=-999999', 0, size - 1],
    ] as const) {
      const part = await fetch(url, { headers: { Range: range } });
      expect(part.status, range).toBe(206);
      expect(part.headers.get('content-range')).toBe(`bytes ${start}-${end}/${size}`);
      expect(part.headers.get('content-length')).toBe(String(end - start + 1));
      expect(await part.text()).toBe(text.slice(start, end + 1));
    }
    for (const range of [`bytes=${size}-`, 'bytes=-0']) {
      const outside = await fetch(url, { headers: { Range: range } });
      expect(outside.status, range).toBe(416);
      expect(outside.headers.get('content-range')).toBe(`bytes */${size}`);
    }
    for (const range of ['bytes=5-2', 'bytes=0-1,4-5', 'bytes=-', 'lines=0-1']) {
      expect((await fetch(url, { headers: { Range: range } })).status, range).toBe(200);
    }
  });

  it('answers health checks and hides files outside the build', async () => {
    const { base } = await setup();
    expect(await (await fetch(`http://${base}/healthz`)).text()).toBe('ok');
    for (const p of ['/%2e%2e/package.json', '/..%2fpackage.json', '/%E0%A4%A']) {
      expect((await fetch(`http://${base}${p}`)).status).toBeGreaterThanOrEqual(400);
    }
  });
});
