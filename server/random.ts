import { randomBytes, randomInt } from 'node:crypto';
import { CODE_ALPHABET, CODE_LENGTH } from '../shared/rules.ts';
import type { Rng } from '../shared/engine.ts';

/** Cryptographic randomness, so tosses and umpire calls can't be predicted. */
export const secureRng: Rng = () => randomInt(2 ** 32) / 2 ** 32;
export const newToken = (): string => randomBytes(24).toString('base64url');
export const newCode = (): string =>
  Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
