import { z } from 'zod';
import { BALLS_PER_OVER, CODE_ALPHABET, CODE_LENGTH, DELIVERIES, NAME_MAX, SHOTS } from './rules.ts';
import type { Seat } from './engine.ts';
import type { MatchView } from './view.ts';

const card = z.union([z.literal(SHOTS), z.enum(DELIVERIES)]);

const action = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('call'), side: z.enum(['heads', 'tails']) }),
  z.strictObject({ type: z.literal('choose'), role: z.enum(['bat', 'bowl']) }),
  z.strictObject({ type: z.literal('over'), cards: z.array(card).length(BALLS_PER_OVER) }),
  z.strictObject({ type: z.literal('play'), card }),
  z.strictObject({ type: z.literal('appeal'), accept: z.boolean() }),
  z.strictObject({ type: z.literal('pick'), index: z.literal([0, 1]) }),
  z.strictObject({ type: z.literal('ready') }),
]);

const name = z.string().max(200).transform((raw) => {
  // Drops control, bidi and other invisible formatting characters.
  const clean = raw.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim();
  return [...clean].slice(0, NAME_MAX).join('').trim() || 'Player';
});

const code = z.string().max(20).transform((raw) => raw.trim().toUpperCase())
  .refine((c) => c.length === CODE_LENGTH && [...c].every((ch) => CODE_ALPHABET.includes(ch)));

export const clientMessage = z.discriminatedUnion('t', [
  z.strictObject({ t: z.literal('create'), name }),
  z.strictObject({ t: z.literal('join'), name, code }),
  z.strictObject({ t: z.literal('bot'), name }),
  z.strictObject({ t: z.literal('quick'), name }),
  z.strictObject({ t: z.literal('cancelQuick') }),
  /** soft: only take the seat if nobody is sitting in it. */
  z.strictObject({ t: z.literal('resume'), token: z.string().max(64), soft: z.boolean() }),
  z.strictObject({ t: z.literal('act'), step: z.int(), action }),
  z.strictObject({ t: z.literal('rematch') }),
  z.strictObject({ t: z.literal('leave') }),
  /** The answer to a ping. */
  z.strictObject({ t: z.literal('pong') }),
]);

export type ClientMessage = z.input<typeof clientMessage>;

export type RoomKind = 'private' | 'quick' | 'bot';

export interface PlayerView {
  name: string;
  bot: boolean;
  connected: boolean;
  /** Left for good; the seat won't come back. */
  left: boolean;
  /** While away during a match: time until they forfeit. */
  awayMs: number | null;
  wantsRematch: boolean;
}

export interface RoomView {
  code: string;
  kind: RoomKind;
  you: Seat;
  players: [PlayerView, PlayerView | null];
  match: MatchView | null;
  /** Time left for the current step, or null when untimed. */
  msLeft: number | null;
  wins: [number, number];
  ties: number;
}

export type ErrorCode = 'bad-message' | 'illegal' | 'no-room' | 'room-full' | 'busy';

export type ServerMessage =
  | { t: 'seat'; token: string; code: string; kind: RoomKind }
  | { t: 'room'; room: RoomView }
  | { t: 'queued' }
  | { t: 'idle' } // out of the queue or the room
  | { t: 'gone' } // the seat to resume no longer exists
  | { t: 'ping' } // is anyone there?
  | { t: 'replaced' } // the seat was opened somewhere else
  | { t: 'error'; code: ErrorCode; message: string };
