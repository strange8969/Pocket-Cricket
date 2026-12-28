// Pure match state machine: apply(state, seat, action, rng) returns a new state or throws.
import {
  APPEALS_PER_MATCH, BALLS, BALLS_PER_OVER, CHASE_STOPS_AT_TARGET, RESULTS, WICKETS,
  battingDeck, bowlingDeck, overturnedRuns,
  type Card, type Delivery, type Shot,
} from './rules.ts';

export type Seat = 0 | 1;
export type Side = 'heads' | 'tails';
/** Returns a number in [0, 1). */
export type Rng = () => number;

export type Phase =
  | 'toss' // the caller calls heads or tails
  | 'choice' // the toss winner chooses to bat or bowl
  | 'over' // both choose six cards
  | 'ball' // both play a card
  | 'appeal' // the batter may appeal a wicket
  | 'umpire' // the batter picks one of two face-down cards
  | 'break' // between innings
  | 'result';

export type Action =
  | { type: 'call'; side: Side }
  | { type: 'choose'; role: 'bat' | 'bowl' }
  | { type: 'over'; cards: Card[] }
  | { type: 'play'; card: Card }
  | { type: 'appeal'; accept: boolean }
  | { type: 'pick'; index: 0 | 1 }
  | { type: 'ready' };

export interface Ball {
  shot: Shot;
  delivery: Delivery;
  out: boolean;
  runs: number;
  appeal: null | 'upheld' | 'overturned';
}

export interface Innings { batting: Seat; balls: Ball[] }

export interface Hand {
  /** Cards not yet assigned to an over. */
  deck: Card[];
  /** What is left of the current over, or null until it is chosen. */
  over: Card[] | null;
  /** The locked card for this ball. */
  picked: Card | null;
}

export interface Result {
  winner: Seat | null;
  by: 'runs' | 'wickets' | 'tie' | 'forfeit';
  margin: number;
}

export interface MatchState {
  phase: Phase;
  /** Goes up whenever the match moves on, so late messages can be recognised. */
  step: number;
  toss: { caller: Seat; call: Side | null; landed: Side | null; winner: Seat | null };
  innings: Innings[];
  hands: [Hand, Hand];
  appealsUsed: [number, number];
  /** Shuffled face-down cards: true means not out. */
  umpire: [boolean, boolean] | null;
  ready: [boolean, boolean];
  result: Result | null;
}

export class IllegalAction extends Error {}

export const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);
export const runsOf = (innings: Innings): number => innings.balls.reduce((n, b) => n + b.runs, 0);
export const wicketsOf = (innings: Innings): number => innings.balls.filter((b) => b.out).length;
export const currentInnings = (s: { innings: Innings[] }): Innings | undefined => s.innings.at(-1);

const emptyHand = (): Hand => ({ deck: [], over: null, picked: null });
const pickFrom = <T>(items: readonly T[], rng: Rng): T => items[Math.floor(rng() * items.length)]!;

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Removes the cards from the pile, or returns null if the pile doesn't hold them all. */
export function take(pile: readonly Card[], cards: readonly Card[]): Card[] | null {
  const left = [...pile];
  for (const card of cards) {
    const i = left.indexOf(card);
    if (i < 0) return null;
    left.splice(i, 1);
  }
  return left;
}

export function newMatch(rng: Rng, step = 0): MatchState {
  return {
    phase: 'toss',
    step,
    toss: { caller: rng() < 0.5 ? 0 : 1, call: null, landed: null, winner: null },
    innings: [],
    hands: [emptyHand(), emptyHand()],
    appealsUsed: [0, 0],
    umpire: null,
    ready: [false, false],
    result: null,
  };
}

/** Seats the match is waiting for. */
export function pendingSeats(s: MatchState): Seat[] {
  const both: Seat[] = [0, 1];
  switch (s.phase) {
    case 'toss': return [s.toss.caller];
    case 'choice': return [s.toss.winner!];
    case 'over': return both.filter((p) => s.hands[p].over === null);
    case 'ball': return both.filter((p) => s.hands[p].picked === null);
    case 'appeal':
    case 'umpire': return [currentInnings(s)!.batting];
    case 'break': return both.filter((p) => !s.ready[p]);
    case 'result': return [];
  }
}

export function apply(state: MatchState, seat: Seat, action: Action, rng: Rng): MatchState {
  if (!pendingSeats(state).includes(seat)) throw new IllegalAction('It is not your turn.');
  const s = structuredClone(state);
  const hand = s.hands[seat];
  const expect = (phase: Phase) => {
    if (s.phase !== phase) throw new IllegalAction('That move does not fit this part of the match.');
  };

  switch (action.type) {
    case 'call': {
      expect('toss');
      const landed: Side = rng() < 0.5 ? 'heads' : 'tails';
      s.toss = {
        caller: seat, call: action.side, landed,
        winner: landed === action.side ? seat : other(seat),
      };
      moveTo(s, 'choice');
      break;
    }
    case 'choose':
      expect('choice');
      beginInnings(s, action.role === 'bat' ? seat : other(seat));
      break;
    case 'over': {
      expect('over');
      if (action.cards.length !== BALLS_PER_OVER) {
        throw new IllegalAction(`Choose exactly ${BALLS_PER_OVER} cards.`);
      }
      const left = take(hand.deck, action.cards);
      if (!left) throw new IllegalAction('You do not have those cards.');
      hand.deck = left;
      hand.over = [...action.cards];
      if (s.hands.every((h) => h.over)) moveTo(s, 'ball');
      break;
    }
    case 'play':
      expect('ball');
      if (!hand.over!.includes(action.card)) throw new IllegalAction('That card is not in this over.');
      hand.picked = action.card;
      if (s.hands.every((h) => h.picked !== null)) bowl(s);
      break;
    case 'appeal':
      expect('appeal');
      if (action.accept) {
        s.appealsUsed[seat]++;
        s.umpire = rng() < 0.5 ? [true, false] : [false, true];
        moveTo(s, 'umpire');
      } else {
        finishBall(s);
      }
      break;
    case 'pick': {
      expect('umpire');
      const ball = currentInnings(s)!.balls.at(-1)!;
      if (s.umpire![action.index]) {
        ball.appeal = 'overturned';
        ball.out = false;
        ball.runs = overturnedRuns(ball.shot);
      } else {
        ball.appeal = 'upheld';
      }
      s.umpire = null;
      finishBall(s);
      break;
    }
    case 'ready':
      expect('break');
      s.ready[seat] = true;
      if (s.ready.every(Boolean)) beginInnings(s, other(s.innings[0]!.batting));
      break;
  }
  return s;
}

export function forfeit(state: MatchState, loser: Seat): MatchState {
  if (state.phase === 'result') return state;
  const s = structuredClone(state);
  s.umpire = null;
  s.result = { winner: other(loser), by: 'forfeit', margin: 0 };
  moveTo(s, 'result');
  return s;
}

/** What the server does for a player who runs out of time. */
export function timeoutAction(s: MatchState, seat: Seat, rng: Rng): Action {
  const hand = s.hands[seat];
  switch (s.phase) {
    case 'toss': return { type: 'call', side: pickFrom(['heads', 'tails'] as const, rng) };
    case 'choice': return { type: 'choose', role: pickFrom(['bat', 'bowl'] as const, rng) };
    case 'over': return { type: 'over', cards: shuffle(hand.deck, rng).slice(0, BALLS_PER_OVER) };
    case 'ball': return { type: 'play', card: pickFrom(hand.over!, rng) };
    case 'appeal': return { type: 'appeal', accept: false };
    case 'umpire': return { type: 'pick', index: pickFrom([0, 1] as const, rng) };
    case 'break': return { type: 'ready' };
    case 'result': throw new IllegalAction('The match is over.');
  }
}

function moveTo(s: MatchState, phase: Phase) {
  s.phase = phase;
  s.step++;
}

function beginInnings(s: MatchState, batting: Seat) {
  s.innings.push({ batting, balls: [] });
  s.hands[batting] = { ...emptyHand(), deck: battingDeck() };
  s.hands[other(batting)] = { ...emptyHand(), deck: bowlingDeck() };
  beginOver(s);
}

function beginOver(s: MatchState) {
  // The last six cards leave nothing to choose, so they are dealt straight in.
  const forced = s.hands[0].deck.length <= BALLS_PER_OVER;
  for (const hand of s.hands) {
    hand.over = forced ? hand.deck : null;
    if (forced) hand.deck = [];
  }
  moveTo(s, forced ? 'ball' : 'over');
}

function bowl(s: MatchState) {
  const innings = currentInnings(s)!;
  const shot = s.hands[innings.batting].picked as Shot;
  const delivery = s.hands[other(innings.batting)].picked as Delivery;
  for (const hand of s.hands) {
    hand.over = take(hand.over!, [hand.picked!]);
    hand.picked = null;
  }
  const outcome = RESULTS[delivery][shot];
  const out = outcome === 'OUT';
  innings.balls.push({ shot, delivery, out, runs: out ? 0 : outcome, appeal: null });
  // Resolved before the innings can end, so a third wicket can be appealed too.
  if (out && s.appealsUsed[innings.batting] < APPEALS_PER_MATCH) moveTo(s, 'appeal');
  else finishBall(s);
}

function finishBall(s: MatchState) {
  const innings = currentInnings(s)!;
  const chasing = s.innings.length === 2;
  const passed = chasing && CHASE_STOPS_AT_TARGET && runsOf(innings) > runsOf(s.innings[0]!);
  if (innings.balls.length >= BALLS || wicketsOf(innings) >= WICKETS || passed) {
    if (chasing) s.result = decide(s.innings[0]!, innings);
    moveTo(s, chasing ? 'result' : 'break');
  } else if (s.hands[0].over!.length === 0) {
    beginOver(s);
  } else {
    moveTo(s, 'ball');
  }
}

function decide(first: Innings, second: Innings): Result {
  const lead = runsOf(second) - runsOf(first);
  if (lead > 0) return { winner: second.batting, by: 'wickets', margin: WICKETS - wicketsOf(second) };
  if (lead < 0) return { winner: first.batting, by: 'runs', margin: -lead };
  return { winner: null, by: 'tie', margin: 0 };
}
