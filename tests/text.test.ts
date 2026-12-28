import { expect, test } from 'vitest';
import { momentOf } from '../client/src/text.ts';
import type { Ball } from '../shared/engine.ts';

const ball = (b: Partial<Ball>): Ball => ({ shot: 0, delivery: 'normal', out: false, runs: 0, appeal: null, ...b });

test('boundaries follow the shot, not the runs', () => {
  expect(momentOf(ball({ shot: 6, runs: 6 }))).toBe('six');
  expect(momentOf(ball({ shot: 4, runs: 4 }))).toBe('four');
  expect(momentOf(ball({ shot: 6, delivery: 'noball', runs: 13 }))).toBe('six');
  expect(momentOf(ball({ shot: 2, delivery: 'noball', runs: 5 }))).toBeNull();
  expect(momentOf(ball({ shot: 0, delivery: 'bye', runs: 4 }))).toBeNull();
  expect(momentOf(ball({ shot: 6, delivery: 'bye', runs: 1 }))).toBeNull();
});

test('a wicket is marked when it falls, not again when the umpire upholds it', () => {
  const out = { shot: 6, delivery: 'caught', out: true } as const;
  expect(momentOf(ball(out))).toBe('wicket');
  expect(momentOf(ball({ ...out, appeal: 'upheld' }))).toBeNull();
  expect(momentOf(ball({ ...out, out: false, runs: 6, appeal: 'overturned' }))).toBe('six');
});
