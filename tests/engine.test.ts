import { describe, expect, it } from 'vitest';
import {
  IllegalAction, apply, forfeit, newMatch, wicketsOf, type MatchState,
} from '../shared/engine.ts';
import {
  BALLS, DELIVERIES, SHOTS, battingDeck, bowlingDeck, type Delivery, type Shot,
} from '../shared/rules.ts';
import { allInHand, atCrease, ball, zero } from './helpers.ts';

// Written out again on purpose: a slip in rules.ts should fail here.
const TABLE: Record<Delivery, string> = {
  normal: '0 1 2 3 4 6',
  caught: '0 1 2 W 4 W',
  runout: '0 W W 3 4 6',
  spin: '0 0 0 3 4 6',
  bye: '4 1 1 1 1 1',
  bowled: '0 W W W W W',
  noball: '1 3 5 7 9 13',
};

const readyBoth = (s: MatchState) =>
  allInHand(apply(apply(s, 0, { type: 'ready' }, zero), 1, { type: 'ready' }, zero));
const decline = (s: MatchState) =>
  apply(s, s.innings.at(-1)!.batting, { type: 'appeal', accept: false }, zero);
const wicket = (s: MatchState, shot: Shot = 1) => {
  const next = ball(s, shot, 'runout');
  return next.phase === 'appeal' ? decline(next) : next;
};

/** First innings: one scoring ball, then three wickets. */
function afterFirstInnings(shot: Shot): MatchState {
  let s = ball(atCrease(), shot, 'normal');
  for (let i = 0; i < 3; i++) s = wicket(s);
  expect(s.phase).toBe('break');
  return readyBoth(s);
}

describe('decks', () => {
  it('hold 18 cards each in the right numbers', () => {
    expect(battingDeck()).toEqual([0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 6, 6]);
    const count = (d: Delivery) => bowlingDeck().filter((c) => c === d).length;
    expect(DELIVERIES.map(count)).toEqual([6, 3, 3, 2, 2, 1, 1]);
    expect(bowlingDeck()).toHaveLength(18);
  });
});

describe('matchups', () => {
  for (const delivery of DELIVERIES) {
    SHOTS.forEach((shot, i) => {
      const want = TABLE[delivery].split(' ')[i]!;
      it(`${delivery} against ${shot} gives ${want}`, () => {
        const result = ball(atCrease(), shot, delivery).innings[0]!.balls[0]!;
        expect(result.out).toBe(want === 'W');
        expect(result.runs).toBe(want === 'W' ? 0 : Number(want));
      });
    });
  }
});

describe('toss', () => {
  it('lets the winner choose, and only the winner', () => {
    let s = newMatch(zero); // seat 0 calls, coin lands heads
    expect(() => apply(s, 1, { type: 'call', side: 'heads' }, zero)).toThrow(IllegalAction);
    s = apply(s, 0, { type: 'call', side: 'tails' }, zero);
    expect(s.toss.winner).toBe(1);
    expect(() => apply(s, 0, { type: 'choose', role: 'bat' }, zero)).toThrow(IllegalAction);
    s = apply(s, 1, { type: 'choose', role: 'bowl' }, zero);
    expect(s.innings[0]!.batting).toBe(0);
    expect(s.phase).toBe('over');
  });
});

describe('choosing an over', () => {
  const start = () => {
    const s = apply(newMatch(zero), 0, { type: 'call', side: 'heads' }, zero);
    return apply(s, 0, { type: 'choose', role: 'bat' }, zero);
  };
  it('rejects wrong counts, cards you lack and a second choice', () => {
    const s = start();
    const over = (cards: Shot[]) => () => apply(s, 0, { type: 'over', cards }, zero);
    expect(over([1, 1, 1])).toThrow(IllegalAction);
    expect(over([6, 6, 6, 1, 1, 1])).toThrow(IllegalAction);
    const chosen = over([1, 1, 1, 2, 2, 2])();
    expect(chosen.phase).toBe('over');
    expect(() => apply(chosen, 0, { type: 'over', cards: [3, 3, 3, 3, 4, 4] }, zero)).toThrow(IllegalAction);
  });
  it('goes 18, 12, then deals the last six', () => {
    let s = start();
    const seen: number[] = [];
    const bat: Shot[] = [0, 1, 1, 2, 2, 3];
    // Only safe pairings, so the innings doesn't end early.
    const plans: Delivery[][] = [
      ['normal', 'normal', 'normal', 'normal', 'normal', 'normal'],
      ['bye', 'caught', 'caught', 'caught', 'spin', 'spin'],
    ];
    for (const plan of plans) {
      seen.push(s.hands[0].deck.length);
      s = apply(s, 0, { type: 'over', cards: bat }, zero);
      s = apply(s, 1, { type: 'over', cards: plan }, zero);
      bat.forEach((shot, i) => { s = ball(s, shot, plan[i]!); });
    }
    expect(seen).toEqual([18, 12]);
    expect(s.phase).toBe('ball');
    expect(s.hands.map((h) => [h.deck.length, h.over!.length])).toEqual([[0, 6], [0, 6]]);
  });
});

describe('ending an innings', () => {
  it('ends on three wickets', () => {
    let s = atCrease();
    s = wicket(wicket(s));
    expect(s.phase).toBe('ball');
    s = wicket(s);
    expect(s.phase).toBe('break');
  });
  it('ends after 18 balls', () => {
    let s = atCrease();
    s.hands[1].over = Array(18).fill('normal');
    for (const shot of battingDeck()) {
      expect(s.phase).toBe('ball');
      s = ball(s, shot, 'normal');
    }
    expect(s.innings[0]!.balls).toHaveLength(BALLS);
    expect(s.phase).toBe('break');
  });
  it('stops the chase once the target is passed, not when level', () => {
    let s = afterFirstInnings(3);
    s = ball(s, 3, 'normal');
    expect(s.phase).toBe('ball');
    s = ball(s, 1, 'normal');
    expect(s.result).toEqual({ winner: 1, by: 'wickets', margin: 3 });
  });
  it('gives the defending side the win by runs', () => {
    let s = afterFirstInnings(6);
    s = ball(s, 2, 'normal');
    for (let i = 0; i < 3; i++) s = wicket(s);
    expect(s.result).toEqual({ winner: 0, by: 'runs', margin: 4 });
  });
  it('calls equal scores a tie', () => {
    let s = afterFirstInnings(3);
    s = ball(s, 3, 'normal');
    for (let i = 0; i < 3; i++) s = wicket(s);
    expect(s.result).toEqual({ winner: null, by: 'tie', margin: 0 });
  });
});

describe('third umpire', () => {
  const appeal = (s: MatchState, index: 0 | 1) => {
    const seat = s.innings.at(-1)!.batting;
    // The zero generator puts NOT OUT first.
    return apply(apply(s, seat, { type: 'appeal', accept: true }, zero), seat, { type: 'pick', index }, zero);
  };
  it('overturns a wicket and scores the shot', () => {
    const s = appeal(ball(atCrease(), 6, 'caught'), 0);
    expect(s.innings[0]!.balls[0]).toMatchObject({ out: false, runs: 6, appeal: 'overturned' });
  });
  it('can be used only once, win or lose', () => {
    let s = appeal(ball(atCrease(), 6, 'caught'), 1);
    expect(s.innings[0]!.balls[0]).toMatchObject({ out: true, runs: 0, appeal: 'upheld' });
    s = ball(s, 3, 'bowled');
    expect(s.phase).toBe('ball');
    expect(wicketsOf(s.innings[0]!)).toBe(2);
  });
  it('is kept when declined', () => {
    const s = decline(ball(atCrease(), 6, 'caught'));
    expect(ball(s, 3, 'bowled').phase).toBe('appeal');
  });
  it('is settled before a third wicket ends the innings', () => {
    const third = ball(wicket(wicket(atCrease())), 2, 'runout');
    expect(third.phase).toBe('appeal');
    expect(appeal(third, 0).phase).toBe('ball');
    expect(appeal(third, 1).phase).toBe('break');
  });
  it('can win the match', () => {
    const s = ball(afterFirstInnings(3), 6, 'caught');
    expect(appeal(s, 0).result).toEqual({ winner: 1, by: 'wickets', margin: 3 });
  });
  it('belongs to the batter', () => {
    const s = ball(atCrease(), 6, 'caught');
    expect(() => apply(s, 1, { type: 'appeal', accept: true }, zero)).toThrow(IllegalAction);
  });
});

describe('forfeit', () => {
  it('hands the win to the other player and freezes the match', () => {
    const s = forfeit(atCrease(), 0);
    expect(s.result).toEqual({ winner: 1, by: 'forfeit', margin: 0 });
    expect(() => apply(s, 0, { type: 'play', card: 1 }, zero)).toThrow(IllegalAction);
    expect(forfeit(s, 1)).toBe(s);
  });
});
