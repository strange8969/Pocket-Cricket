import {
  IllegalAction, apply, forfeit, newMatch, pendingSeats, timeoutAction,
  type Action, type MatchState, type Rng, type Seat,
} from '../shared/engine.ts';
import type { ErrorCode, PlayerView, RoomKind, RoomView, ServerMessage } from '../shared/protocol.ts';
import { CLOCKS } from '../shared/rules.ts';
import { viewFor } from '../shared/view.ts';
import { decide } from './bot.ts';
import { newCode, newToken, secureRng } from './random.ts';

export interface Timings {
  over: number;
  ball: number;
  /** Toss, bat/bowl choice and appeal. */
  short: number;
  break: number;
  /** Away this long during a match against a person: forfeit. */
  away: number;
  /** Away this long otherwise (waiting for a friend, playing the bot, after a match): seat freed. */
  idle: number;
  botMin: number;
  botMax: number;
}

export const TIMINGS: Timings = {
  over: CLOCKS.over * 1000, ball: CLOCKS.ball * 1000, short: CLOCKS.short * 1000, break: CLOCKS.break * 1000,
  away: CLOCKS.away * 1000, idle: 10 * 60_000, botMin: 700, botMax: 1600,
};

const MAX_ROOMS = 5000;
export const BOT_NAME = 'Computer';

/** One browser connection. A connection sits in at most one seat. */
export interface Conn {
  send(message: ServerMessage): void;
  room: Room | null;
  seat: Seat;
}

interface Player {
  name: string;
  bot: boolean;
  token: string;
  conn: Conn | null;
  left: boolean;
  wantsRematch: boolean;
  awayTimer: ReturnType<typeof setTimeout> | undefined;
  awayUntil: number | null;
}

export interface Room {
  code: string;
  kind: RoomKind;
  players: Player[];
  match: MatchState | null;
  /** The step the current timer belongs to. */
  timedStep: number;
  timer: ReturnType<typeof setTimeout> | undefined;
  deadline: number | null;
  botTimer: ReturnType<typeof setTimeout> | undefined;
  counted: boolean;
  wins: [number, number];
  ties: number;
}

export class Rooms {
  readonly byCode = new Map<string, Room>();
  readonly byToken = new Map<string, { room: Room; seat: Seat }>();
  private readonly timings: Timings;
  private readonly rng: Rng;

  constructor(timings: Timings = TIMINGS, rng: Rng = secureRng) {
    this.timings = timings;
    this.rng = rng;
  }

  createPrivate(conn: Conn, name: string) {
    const room = this.open('private', conn);
    if (!room) return;
    this.sit(room, conn, name);
    this.broadcast(room);
  }

  createBot(conn: Conn, name: string) {
    const room = this.open('bot', conn);
    if (!room) return;
    this.sit(room, conn, name);
    this.sit(room, null, BOT_NAME);
    this.start(room);
  }

  /** Returns false when the server is full. */
  createQuick(a: Conn, nameA: string, b: Conn, nameB: string): boolean {
    const room = this.open('quick', a, b);
    if (!room) return false;
    this.sit(room, a, nameA);
    this.sit(room, b, nameB);
    this.start(room);
    return true;
  }

  join(conn: Conn, name: string, code: string) {
    const room = this.byCode.get(code);
    if (!room || room.kind !== 'private') return fail(conn, 'no-room', 'No match has that code. Check it with your friend.');
    if (room.players.length > 1) return fail(conn, 'room-full', 'That match already has two players.');
    this.sit(room, conn, name);
    this.start(room);
  }

  resume(conn: Conn, token: string, soft: boolean) {
    const found = this.byToken.get(token);
    const player = found?.room.players[found.seat];
    if (!found || !player || player.left || (soft && player.conn)) return conn.send({ t: 'gone' });
    if (player.conn) {
      player.conn.room = null;
      player.conn.send({ t: 'replaced' });
    }
    this.attach(found.room, found.seat, conn);
    this.broadcast(found.room);
  }

  act(conn: Conn, step: number, action: Action) {
    const room = conn.room;
    if (!room?.match) return fail(conn, 'illegal', 'There is no match to play.');
    // A message for a step that has passed: the timer or a double tap got there first.
    if (step !== room.match.step) return conn.send({ t: 'room', room: this.view(room, conn.seat) });
    try {
      room.match = apply(room.match, conn.seat, action, this.rng);
    } catch (e) {
      if (!(e instanceof IllegalAction)) throw e;
      return fail(conn, 'illegal', e.message);
    }
    this.changed(room);
  }

  rematch(conn: Conn) {
    const room = conn.room;
    if (room?.match?.phase !== 'result' || room.players.some((p) => p.left)) return;
    room.players[conn.seat]!.wantsRematch = true;
    if (room.players.every((p) => p.wantsRematch || p.bot)) this.start(room);
    else this.broadcast(room);
  }

  leave(conn: Conn) {
    const room = conn.room;
    if (room) {
      if (room.match) room.match = forfeit(room.match, conn.seat);
      this.free(room, conn.seat);
    }
    conn.send({ t: 'idle' });
  }

  /** The connection closed; the seat is kept for a while. */
  drop(conn: Conn) {
    const room = conn.room;
    if (!room) return;
    conn.room = null;
    const player = room.players[conn.seat]!;
    player.conn = null;
    this.startAway(room, conn.seat);
    this.broadcast(room);
  }

  close() {
    for (const room of [...this.byCode.values()]) this.destroy(room);
  }

  private open(kind: RoomKind, ...conns: Conn[]): Room | null {
    if (this.byCode.size >= MAX_ROOMS) {
      for (const c of conns) fail(c, 'busy', 'Every table is taken right now. Try again in a few minutes.');
      return null;
    }
    let code = newCode();
    while (this.byCode.has(code)) code = newCode();
    const room: Room = {
      code, kind, players: [], match: null, timedStep: -1, timer: undefined, deadline: null,
      botTimer: undefined, counted: false, wins: [0, 0], ties: 0,
    };
    this.byCode.set(code, room);
    return room;
  }

  private sit(room: Room, conn: Conn | null, name: string) {
    const seat = room.players.length as Seat;
    const token = newToken();
    room.players.push({
      name, token, bot: !conn, conn: null, left: false, wantsRematch: false,
      awayTimer: undefined, awayUntil: null,
    });
    if (!conn) return;
    this.byToken.set(token, { room, seat });
    this.attach(room, seat, conn);
  }

  private attach(room: Room, seat: Seat, conn: Conn) {
    const player = room.players[seat]!;
    clearTimeout(player.awayTimer);
    player.awayUntil = null;
    player.conn = conn;
    conn.room = room;
    conn.seat = seat;
    conn.send({ t: 'seat', token: player.token, code: room.code, kind: room.kind });
  }

  private start(room: Room) {
    room.match = newMatch(this.rng, (room.match?.step ?? 0) + 1);
    room.counted = false;
    room.players.forEach((p, seat) => {
      p.wantsRematch = false;
      // Someone who stepped out while waiting is now holding up a match.
      if (!p.bot && !p.conn) this.startAway(room, seat as Seat);
    });
    this.changed(room);
  }

  private playing(room: Room): boolean {
    return !!room.match && room.match.phase !== 'result';
  }

  private startAway(room: Room, seat: Seat) {
    const player = room.players[seat]!;
    const forfeits = this.playing(room) && room.kind !== 'bot';
    const ms = forfeits ? this.timings.away : this.timings.idle;
    clearTimeout(player.awayTimer);
    player.awayUntil = forfeits ? Date.now() + ms : null;
    player.awayTimer = setTimeout(() => {
      player.awayUntil = null;
      if (forfeits && this.playing(room)) {
        room.match = forfeit(room.match!, seat);
        this.startAway(room, seat); // they can still come back to see the result
        this.changed(room);
      } else if (this.playing(room) && room.kind !== 'bot') {
        this.startAway(room, seat);
      } else {
        this.free(room, seat);
      }
    }, ms);
  }

  /** Gives up a seat for good. */
  private free(room: Room, seat: Seat) {
    const player = room.players[seat]!;
    clearTimeout(player.awayTimer);
    this.byToken.delete(player.token);
    player.left = true;
    player.awayUntil = null;
    if (player.conn) player.conn.room = null;
    player.conn = null;
    if (room.players.every((p) => p.left || p.bot)) this.destroy(room);
    else this.changed(room);
  }

  private destroy(room: Room) {
    clearTimeout(room.timer);
    clearTimeout(room.botTimer);
    for (const p of room.players) {
      clearTimeout(p.awayTimer);
      this.byToken.delete(p.token);
      if (p.conn) p.conn.room = null;
    }
    this.byCode.delete(room.code);
  }

  /** Call after every change to the match. */
  private changed(room: Room) {
    const match = room.match;
    if (match?.phase === 'result' && !room.counted) {
      room.counted = true;
      if (match.result!.winner === null) room.ties++;
      else room.wins[match.result!.winner]++;
    }
    if (match) {
      this.setTimer(room, match);
      this.wakeBot(room);
    }
    this.broadcast(room);
  }

  private setTimer(room: Room, match: MatchState) {
    if (room.timedStep === match.step) return; // same step: the clock keeps running
    room.timedStep = match.step;
    clearTimeout(room.timer);
    room.deadline = null;
    if (room.kind === 'bot' || match.phase === 'result') return;
    const t = this.timings;
    const ms = { over: t.over, ball: t.ball, break: t.break, toss: t.short, choice: t.short, appeal: t.short, umpire: t.short }[match.phase];
    room.deadline = Date.now() + ms;
    room.timer = setTimeout(() => {
      let s = room.match!;
      for (const seat of pendingSeats(s)) s = apply(s, seat, timeoutAction(s, seat, this.rng), this.rng);
      room.match = s;
      this.changed(room);
    }, ms);
  }

  private wakeBot(room: Room) {
    const seat = room.players.findIndex((p) => p.bot) as Seat | -1;
    if (seat === -1) return;
    clearTimeout(room.botTimer);
    if (!pendingSeats(room.match!).includes(seat)) return;
    const { botMin, botMax } = this.timings;
    room.botTimer = setTimeout(() => {
      const action = decide(viewFor(room.match!, seat), this.rng);
      if (!action) return;
      room.match = apply(room.match!, seat, action, this.rng);
      this.changed(room);
    }, botMin + this.rng() * (botMax - botMin));
  }

  private broadcast(room: Room) {
    room.players.forEach((p, seat) => p.conn?.send({ t: 'room', room: this.view(room, seat as Seat) }));
  }

  private view(room: Room, you: Seat): RoomView {
    const now = Date.now();
    const player = (p: Player): PlayerView => ({
      name: p.name,
      bot: p.bot,
      connected: p.bot || !!p.conn,
      left: p.left,
      awayMs: p.awayUntil && Math.max(0, p.awayUntil - now),
      wantsRematch: p.wantsRematch,
    });
    const second = room.players[1];
    return {
      code: room.code,
      kind: room.kind,
      you,
      players: [player(room.players[0]!), second ? player(second) : null],
      match: room.match && viewFor(room.match, you),
      msLeft: room.deadline && Math.max(0, room.deadline - now),
      wins: room.wins,
      ties: room.ties,
    };
  }
}

export function fail(conn: Conn, code: ErrorCode, message: string) {
  conn.send({ t: 'error', code, message });
}

