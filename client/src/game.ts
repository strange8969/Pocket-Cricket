// The live connection and everything the screens read from it.
import { useSyncExternalStore } from 'react';
import type { Action } from '../../shared/engine.ts';
import type { ClientMessage, RoomView, ServerMessage } from '../../shared/protocol.ts';

export interface GameState {
  online: boolean;
  /** Asking the server for a seat we held before. */
  resuming: boolean;
  room: RoomView | null;
  /** performance.now() when the room arrived, for counting its clocks down. */
  roomAt: number;
  queuedAt: number | null;
  message: string | null;
  /** The seat was opened in another tab; this one has stopped. */
  replaced: boolean;
}

interface Ticket { token: string; code: string; kind: string }

const KEY = 'pocket-cricket.seat';
const NAME_KEY = 'pocket-cricket.name';

function read(store: () => Storage, key: string): string | null {
  try { return store().getItem(key); } catch { return null; }
}
function write(store: () => Storage, key: string, value: string | null) {
  try {
    if (value === null) store().removeItem(key);
    else store().setItem(key, value);
  } catch { /* private browsing: play on without it */ }
}
const session = () => sessionStorage;
const local = () => localStorage;

export const savedName = () => read(local, NAME_KEY) ?? '';
export const saveName = (name: string) => write(local, NAME_KEY, name);
export const codeInUrl = () => /^\/r\/([^/]+)/.exec(location.pathname)?.[1]?.toUpperCase() ?? null;
export const inviteLink = (code: string) => `${location.origin}/r/${code}`;

/** This tab's own seat, or one left behind by a tab that was closed. */
function ticket(): (Ticket & { soft: boolean }) | null {
  for (const [store, soft] of [[session, false], [local, true]] as const) {
    try {
      const t = JSON.parse(read(store, KEY) ?? 'null') as Ticket | null;
      const code = codeInUrl();
      if (t?.token && (!code || code === t.code)) return { ...t, soft };
    } catch { /* unreadable: ignore */ }
  }
  return null;
}

class Game {
  state: GameState = {
    online: false, resuming: false, room: null, roomAt: 0, queuedAt: null, message: null, replaced: false,
  };
  private ws: WebSocket | null = null;
  private listeners = new Set<() => void>();
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  start() {
    this.connect();
    const wake = () => {
      if (document.visibilityState === 'visible' && !this.ws && !this.state.replaced) this.connect();
    };
    addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  snapshot = () => this.state;

  send(m: ClientMessage) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }
  act(action: Action) {
    const match = this.state.room?.match;
    if (match) this.send({ t: 'act', step: match.step, action });
  }
  dismiss() { this.set({ message: null }); }

  private set(patch: Partial<GameState>) {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn();
  }

  private connect() {
    clearTimeout(this.timer);
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.ws = ws;
    if (ticket()) this.set({ resuming: true });
    ws.onopen = () => {
      this.retry = 0;
      const t = ticket();
      this.set({ online: true, resuming: !!t });
      if (t) this.send({ t: 'resume', token: t.token, soft: t.soft });
    };
    ws.onmessage = (e) => this.receive(JSON.parse(String(e.data)) as ServerMessage);
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.set({ online: false, queuedAt: null });
      if (this.state.replaced) return;
      this.timer = setTimeout(() => this.connect(), Math.min(8000, 400 * 2 ** this.retry++));
    };
  }

  private receive(m: ServerMessage) {
    switch (m.t) {
      case 'seat': {
        const saved = JSON.stringify({ token: m.token, code: m.code, kind: m.kind } satisfies Ticket);
        write(session, KEY, saved);
        write(local, KEY, saved);
        history.replaceState(null, '', m.kind === 'private' ? `/r/${m.code}` : '/');
        return;
      }
      case 'room':
        return this.set({ room: m.room, roomAt: performance.now(), resuming: false, queuedAt: null, message: null });
      case 'ping':
        return this.send({ t: 'pong' });
      case 'queued':
        return this.set({ queuedAt: performance.now(), message: null });
      case 'idle':
        this.forget();
        history.replaceState(null, '', '/');
        return this.set({ room: null, queuedAt: null });
      case 'gone': {
        const had = this.state.room !== null || read(session, KEY) !== null;
        // A closed tab's seat may belong to another tab now, so leave its record alone.
        if (had) this.forget();
        return this.set({
          room: null, resuming: false,
          message: had ? 'That match has ended. Start a new one below.' : null,
        });
      }
      case 'replaced':
        write(session, KEY, null);
        return this.set({ replaced: true });
      case 'error':
        // Illegal moves mean a tap crossed with the clock; the next room update settles it.
        if (m.code !== 'illegal') this.set({ message: m.message });
    }
  }

  private forget() {
    const mine = read(session, KEY);
    if (read(local, KEY) === mine) write(local, KEY, null);
    write(session, KEY, null);
  }
}

export const game = new Game();
export const useGame = () => useSyncExternalStore(game.subscribe, game.snapshot);
