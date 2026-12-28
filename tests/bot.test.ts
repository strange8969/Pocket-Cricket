import { describe, expect, it } from 'vitest';
import { apply, newMatch, pendingSeats, timeoutAction } from '../shared/engine.ts';
import { viewFor } from '../shared/view.ts';
import { decide } from '../server/bot.ts';
import { seeded } from './helpers.ts';

describe('bot', () => {
  it('always moves legally and beats random play', () => {
    let wins = 0;
    let losses = 0;
    for (let seed = 1; seed <= 600; seed++) {
      const rng = seeded(seed);
      let s = newMatch(rng);
      while (s.phase !== 'result') {
        const seat = pendingSeats(s)[0]!;
        const action = seat === 1 ? decide(viewFor(s, 1), rng)! : timeoutAction(s, 0, rng);
        s = apply(s, seat, action, rng);
      }
      if (s.result!.winner === 1) wins++;
      if (s.result!.winner === 0) losses++;
    }
    console.log(`bot ${wins}, random ${losses}`);
    expect(wins).toBeGreaterThan(losses * 1.3);
  }, 60_000);
});
