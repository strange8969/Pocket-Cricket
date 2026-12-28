// Every rule of the game lives here. To correct a rule, change it here only.

/** Check that the name is free before launch. */
export const GAME_NAME = 'Pocket Cricket';

export const SHOTS = [0, 1, 2, 3, 4, 6] as const;
export type Shot = (typeof SHOTS)[number];

export const DELIVERIES = ['normal', 'caught', 'runout', 'spin', 'bye', 'bowled', 'noball'] as const;
export type Delivery = (typeof DELIVERIES)[number];

export type Card = Shot | Delivery;
export type Outcome = number | 'OUT';

export const OVERS = 3;
export const BALLS_PER_OVER = 6;
export const BALLS = OVERS * BALLS_PER_OVER;
export const WICKETS = 3;
export const APPEALS_PER_MATCH = 1;

export const SHOT_COUNTS: Record<Shot, number> = { 0: 2, 1: 4, 2: 4, 3: 4, 4: 2, 6: 2 };

export const DELIVERY_COUNTS: Record<Delivery, number> = {
  normal: 6, caught: 3, runout: 3, spin: 2, bye: 2, bowled: 1, noball: 1,
};

/** Result of each delivery against each shot. Confirmed unless noted. */
export const RESULTS: Record<Delivery, Record<Shot, Outcome>> = {
  normal: { 0: 0, 1: 1, 2: 2, 3: 3, 4: 4, 6: 6 },
  caught: { 0: 0, 1: 1, 2: 2, 3: 'OUT', 4: 4, 6: 'OUT' },
  runout: { 0: 0, 1: 'OUT', 2: 'OUT', 3: 3, 4: 4, 6: 6 },
  spin: { 0: 0, 1: 0, 2: 0, 3: 3, 4: 4, 6: 6 },
  // From the video: a non-zero shot scores 1 and the shot itself doesn't count.
  bye: { 0: 4, 1: 1, 2: 1, 3: 1, 4: 1, 6: 1 },
  bowled: { 0: 0, 1: 'OUT', 2: 'OUT', 3: 'OUT', 4: 'OUT', 6: 'OUT' }, // assumption: a 0 is never out
  noball: { 0: 1, 1: 3, 2: 5, 3: 7, 4: 9, 6: 13 }, // from blurry card text: 1 + double the shot
};

/** Assumption: a wicket overturned by the third umpire scores the shot's runs. */
export const overturnedRuns = (shot: Shot): number => shot;

/** Assumption: the chase stops as soon as the target is reached. */
export const CHASE_STOPS_AT_TARGET = true;

/** Seconds allowed for each decision against a person. There is no clock against the computer. */
export const CLOCKS = {
  over: 60,
  ball: 20,
  /** Toss, bat or bowl choice and appeal. */
  short: 15,
  break: 30,
  /** Away this long during a match against a person: the match is lost. */
  away: 60,
} as const;

export const NAME_MAX = 16;
export const CODE_LENGTH = 6;
/** No 0/O, 1/I/L: codes get read out loud. */
export const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

const expand = <T extends Card>(cards: readonly T[], counts: Record<T, number>): T[] =>
  cards.flatMap((c) => Array<T>(counts[c]).fill(c));

export const battingDeck = (): Shot[] => expand(SHOTS, SHOT_COUNTS);
export const bowlingDeck = (): Delivery[] => expand(DELIVERIES, DELIVERY_COUNTS);
