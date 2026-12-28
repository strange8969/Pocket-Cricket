// The computer player. It gets the same restricted view as a person, never the match state.
import { shuffle, type Action, type Rng } from '../shared/engine.ts';
import {
  BALLS, BALLS_PER_OVER, RESULTS, WICKETS, type Card, type Delivery, type Shot,
} from '../shared/rules.ts';
import type { MatchView } from '../shared/view.ts';

/** Runs a wicket is worth right now: more when few wickets are left and many balls remain. */
function wicketValue(view: MatchView): number {
  const innings = view.innings.at(-1)!;
  const ballsLeft = BALLS - innings.balls.length;
  const wicketsLeft = WICKETS - innings.wickets;
  return Math.min(9, (ballsLeft * 1.6) / (wicketsLeft + 1));
}

/** How good a card is for whoever holds it, averaged over what the opponent may still have. */
export function cardValue(view: MatchView, card: Card): number {
  const batting = view.innings.at(-1)!.batting === view.you;
  const cost = wicketValue(view);
  const unknown = view.opponentUnplayed;
  let total = 0;
  for (const theirs of unknown) {
    const result = batting
      ? RESULTS[theirs as Delivery][card as Shot]
      : RESULTS[card as Delivery][theirs as Shot];
    total += result === 'OUT' ? -cost : result;
  }
  const forBatter = total / Math.max(1, unknown.length);
  return batting ? forBatter : -forBatter;
}

/** Picks better cards more often, but not always: a predictable bot is easy to beat. */
function weighted(cards: Card[], view: MatchView, rng: Rng): Card {
  const weights = cards.map((c) => Math.exp(cardValue(view, c) / 1.5));
  let roll = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < cards.length; i++) {
    roll -= weights[i]!;
    if (roll < 0) return cards[i]!;
  }
  return cards.at(-1)!;
}

function chooseOver(view: MatchView, rng: Rng): Card[] {
  const left = shuffle(view.deck, rng);
  const chosen: Card[] = [];
  while (chosen.length < BALLS_PER_OVER) {
    const card = weighted(left, view, rng);
    left.splice(left.indexOf(card), 1);
    chosen.push(card);
  }
  return chosen;
}

export function decide(view: MatchView, rng: Rng): Action | null {
  if (!view.yourMove) return null;
  switch (view.phase) {
    case 'toss': return { type: 'call', side: rng() < 0.5 ? 'heads' : 'tails' };
    case 'choice': return { type: 'choose', role: rng() < 0.5 ? 'bat' : 'bowl' };
    case 'over': return { type: 'over', cards: chooseOver(view, rng) };
    case 'ball': return { type: 'play', card: weighted(view.over!, view, rng) };
    case 'appeal': {
      const innings = view.innings.at(-1)!;
      const last = innings.balls.at(-1)!;
      const lateOn = innings.balls.length > BALLS / 2;
      const accept = innings.wickets >= WICKETS || last.shot >= 4 || (lateOn && rng() < 0.6);
      return { type: 'appeal', accept };
    }
    case 'umpire': return { type: 'pick', index: rng() < 0.5 ? 0 : 1 };
    case 'break': return { type: 'ready' };
    case 'result': return null;
  }
}

