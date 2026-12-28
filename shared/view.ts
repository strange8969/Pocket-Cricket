// The only path from match state to a player. Hidden information is left out here.
import {
  APPEALS_PER_MATCH, battingDeck, bowlingDeck, type Card,
} from './rules.ts';
import {
  currentInnings, other, pendingSeats, runsOf, take, wicketsOf,
  type Ball, type MatchState, type Phase, type Result, type Seat,
} from './engine.ts';

export interface InningsView { batting: Seat; balls: Ball[]; runs: number; wickets: number }

export interface MatchView {
  you: Seat;
  phase: Phase;
  step: number;
  /** The match is waiting for you. */
  yourMove: boolean;
  /** The match is waiting for the opponent. */
  theirMove: boolean;
  toss: MatchState['toss'];
  innings: InningsView[];
  /** Runs the chasing side needs in total, once known. */
  target: number | null;
  /** Your cards not yet assigned to an over. */
  deck: Card[];
  /** Your cards left in this over, or null until you choose. */
  over: Card[] | null;
  /** Your locked card for this ball. */
  picked: Card | null;
  /** Opponent cards not yet revealed this innings. Follows from the balls already played. */
  opponentUnplayed: Card[];
  appealsLeft: [number, number];
  result: Result | null;
}

export function viewFor(s: MatchState, you: Seat): MatchView {
  const innings = currentInnings(s);
  const pending = pendingSeats(s);
  const mine = s.hands[you];
  let opponentUnplayed: Card[] = [];
  if (innings) {
    const opponentBats = innings.batting !== you;
    opponentUnplayed = opponentBats
      ? take(battingDeck(), innings.balls.map((b) => b.shot))!
      : take(bowlingDeck(), innings.balls.map((b) => b.delivery))!;
  }
  return {
    you,
    phase: s.phase,
    step: s.step,
    yourMove: pending.includes(you),
    theirMove: pending.includes(other(you)),
    toss: { ...s.toss },
    innings: s.innings.map((i) => ({
      batting: i.batting,
      balls: i.balls.map((b) => ({ ...b })),
      runs: runsOf(i),
      wickets: wicketsOf(i),
    })),
    target: s.innings[0] && (s.innings.length === 2 || s.phase === 'break')
      ? runsOf(s.innings[0]) + 1 : null,
    deck: [...mine.deck],
    over: mine.over && [...mine.over],
    picked: mine.picked,
    opponentUnplayed,
    appealsLeft: [APPEALS_PER_MATCH - s.appealsUsed[0], APPEALS_PER_MATCH - s.appealsUsed[1]],
    result: s.result && { ...s.result },
  };
}
