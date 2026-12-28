import { describe, expect, it } from 'vitest';
import { apply, newMatch, other, type MatchState, type Seat } from '../shared/engine.ts';
import { viewFor } from '../shared/view.ts';
import { atCrease, ball, randomStep, seeded, zero } from './helpers.ts';

/**
 * Swaps everything the player must not know for something else.
 * If the view changes, the view leaks.
 */
function scramble(s: MatchState, you: Seat): MatchState {
  const copy = structuredClone(s);
  const theirs = copy.hands[other(you)];
  theirs.deck = theirs.deck.map(() => 'SECRET' as never);
  if (theirs.over) theirs.over = theirs.over.map(() => 'SECRET' as never);
  if (theirs.picked !== null) theirs.picked = 'SECRET' as never;
  if (copy.umpire) copy.umpire = [copy.umpire[1], copy.umpire[0]];
  return copy;
}

describe('player view', () => {
  it('never depends on hidden information', () => {
    const phases = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) {
      const rng = seeded(seed);
      let s = newMatch(rng);
      while (s.phase !== 'result') {
        phases.add(s.phase);
        for (const you of [0, 1] as const) {
          expect(JSON.stringify(viewFor(scramble(s, you), you))).toBe(JSON.stringify(viewFor(s, you)));
        }
        s = randomStep(s, rng);
      }
    }
    expect([...phases].sort()).toEqual(['appeal', 'ball', 'break', 'choice', 'over', 'toss', 'umpire']);
  });

  it('says only that the opponent has locked in', () => {
    const before = viewFor(atCrease(), 1);
    const after = viewFor(apply(atCrease(), 0, { type: 'play', card: 6 }, zero), 1);
    expect(before.theirMove).toBe(true);
    expect(after).toEqual({ ...before, theirMove: false });
  });

  it('has no umpire order in it', () => {
    let s = ball(atCrease(), 6, 'caught');
    s = apply(s, 0, { type: 'appeal', accept: true }, zero);
    expect(s.umpire).toEqual([true, false]);
    expect(viewFor(s, 0)).not.toHaveProperty('umpire');
  });
});
