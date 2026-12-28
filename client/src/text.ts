import type { Ball, Result, Seat } from '../../shared/engine.ts';
import { RESULTS, SHOTS, type Card, type Delivery, type Shot } from '../../shared/rules.ts';

export const SHOT_NAMES: Record<Shot, string> = {
  0: 'Block', 1: 'Single', 2: 'Two', 3: 'Three', 4: 'Four', 6: 'Six',
};
export const DELIVERY_NAMES: Record<Delivery, string> = {
  normal: 'Normal', caught: 'Caught', runout: 'Run Out', spin: 'Spin', bye: 'Bye',
  bowled: 'Clean Bowled', noball: 'No Ball',
};

export const isShot = (card: Card): card is Shot => typeof card === 'number';
export const cardName = (card: Card) => (isShot(card) ? SHOT_NAMES[card] : DELIVERY_NAMES[card]);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Spoken version of a card, including what a bowling card does. */
export function cardLabel(card: Card): string {
  if (isShot(card)) return card === 0 ? 'Block, 0' : `${SHOT_NAMES[card]}, ${card}`;
  const results = SHOTS.map((s) => {
    const r = RESULTS[card][s];
    return `${s} ${r === 'OUT' ? 'is out' : `gives ${r}`}`;
  });
  return `${DELIVERY_NAMES[card]}: ${results.join(', ')}`;
}

/** What a scorer would write in the book. Letters come first: a handwritten 1b looks like lb. */
export function mark(b: Ball): string {
  if (b.out) return 'W';
  if (b.appeal === 'overturned') return String(b.runs);
  if (b.delivery === 'noball') return `nb${b.runs}`;
  if (b.delivery === 'bye') return `b${b.runs}`;
  return b.runs === 0 ? '•' : String(b.runs);
}

const HOW_OUT: Partial<Record<Delivery, string>> = {
  caught: 'Caught!', runout: 'Run out!', bowled: 'Clean bowled!',
};

export function headline(b: Ball): string {
  if (b.appeal === 'upheld') return 'Still out!';
  if (b.appeal === 'overturned') return `Not out! ${plural(b.runs, 'run')}`;
  if (b.out) return HOW_OUT[b.delivery] ?? 'Out!';
  if (b.delivery === 'noball') return `No ball, ${plural(b.runs, 'run')}`;
  if (b.delivery === 'bye') return plural(b.runs, 'bye');
  return b.runs === 0 ? 'Dot ball' : plural(b.runs, 'run');
}

export function resultLine(r: Result, you: Seat, names: [string, string]): string {
  if (r.winner === null) return "It's a tie";
  const won = r.winner === you;
  if (r.by === 'forfeit') return won ? `You win. ${names[you === 0 ? 1 : 0]} left the match` : 'You left, so the match is lost';
  const margin = r.by === 'runs' ? plural(r.margin, 'run') : plural(r.margin, 'wicket');
  return `${won ? 'You' : names[r.winner]} won by ${margin}`;
}

export type Moment = 'six' | 'four' | 'wicket';

/** The ball's big moment, if it has one. Boundaries follow the shot, since byes and no balls can score 4 as well. */
export function momentOf(b: Ball): Moment | null {
  if (b.out) return b.appeal === null ? 'wicket' : null;
  // A bye scores without the shot counting.
  if (b.runs === 0 || (b.delivery === 'bye' && b.appeal === null)) return null;
  return b.shot === 6 ? 'six' : b.shot === 4 ? 'four' : null;
}
