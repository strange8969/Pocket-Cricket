import {
  apply, newMatch, other, pendingSeats, timeoutAction,
  type MatchState, type Rng, type Seat,
} from '../shared/engine.ts';
import { battingDeck, bowlingDeck, type Delivery, type Shot } from '../shared/rules.ts';

/** Small seeded generator, so failures can be replayed. */
export function seeded(seed: number): Rng {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const zero: Rng = () => 0;

/** A match at the first ball with seat 0 batting and every card in hand. */
export function atCrease(): MatchState {
  let s = newMatch(zero);
  s = apply(s, 0, { type: 'call', side: 'heads' }, zero);
  s = apply(s, 0, { type: 'choose', role: 'bat' }, zero);
  return allInHand(s);
}

/** Puts the whole deck in the over, so a test can play any card it likes. */
export function allInHand(s: MatchState): MatchState {
  const copy = structuredClone(s);
  const batting = copy.innings.at(-1)!.batting;
  copy.hands[batting] = { deck: [], over: battingDeck(), picked: null };
  copy.hands[other(batting)] = { deck: [], over: bowlingDeck(), picked: null };
  copy.phase = 'ball';
  return copy;
}

export function ball(s: MatchState, shot: Shot, delivery: Delivery): MatchState {
  const batting = s.innings.at(-1)!.batting;
  const mid = apply(s, batting, { type: 'play', card: shot }, zero);
  return apply(mid, other(batting), { type: 'play', card: delivery }, zero);
}

export function randomStep(s: MatchState, rng: Rng): MatchState {
  const seats = pendingSeats(s);
  const seat = seats[Math.floor(rng() * seats.length)] as Seat;
  const action = s.phase === 'appeal'
    ? { type: 'appeal' as const, accept: rng() < 0.7 }
    : timeoutAction(s, seat, rng);
  return apply(s, seat, action, rng);
}
