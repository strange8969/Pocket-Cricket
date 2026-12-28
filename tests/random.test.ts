import { describe, it } from 'vitest';
import { newMatch, other, runsOf, wicketsOf } from '../shared/engine.ts';
import { BALLS, WICKETS, battingDeck, bowlingDeck } from '../shared/rules.ts';
import { randomStep, seeded } from './helpers.ts';

describe('random matches', () => {
  it('5,000 of them all finish legally', () => {
    const subset = (used: unknown[], deck: unknown[]) =>
      new Set(used).size > 0 && used.every((c) =>
        used.filter((x) => x === c).length <= deck.filter((x) => x === c).length);
    for (let seed = 1; seed <= 5000; seed++) {
      const rng = seeded(seed);
      let s = newMatch(rng);
      let steps = 0;
      while (s.phase !== 'result') {
        const before = s.step;
        s = randomStep(s, rng);
        if (s.step < before || ++steps > 400) throw new Error(`seed ${seed} is stuck`);
      }
      const [a, b] = s.innings as [typeof s.innings[0], typeof s.innings[0]];
      const fail = (why: string) => { throw new Error(`seed ${seed}: ${why}`); };
      if (a!.batting !== other(b!.batting)) fail('same side batted twice');
      for (const inn of [a!, b!]) {
        if (inn.balls.length > BALLS || wicketsOf(inn) > WICKETS) fail('innings too long');
        if (!subset(inn.balls.map((x) => x.shot), battingDeck())) fail('shot reused');
        if (!subset(inn.balls.map((x) => x.delivery), bowlingDeck())) fail('delivery reused');
      }
      if (a!.balls.length < BALLS && wicketsOf(a!) < WICKETS) fail('first innings cut short');
      const lead = runsOf(b!) - runsOf(a!);
      const winner = lead > 0 ? b!.batting : lead < 0 ? a!.batting : null;
      if (s.result!.winner !== winner) fail('wrong winner');
      if (s.appealsUsed.some((n) => n > 1)) fail('appealed twice');
    }
  }, 60_000);
});
