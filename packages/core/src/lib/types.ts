import type { Ability } from './abilities.js';

/** An ability check, a saving throw or an attack roll. */
export type D20Kind = 'check' | 'save' | 'attack';

/** Something added to the roll, and what it comes from. */
export interface Bonus {
  label: string;
  /** Negative for a penalty. */
  value: number;
}

export interface D20Result {
  /** `null` when there was nothing to beat, as for initiative. */
  success: boolean | null;
  /** Critical hit; only for an attack. */
  critical: boolean;
  /** The d20 that counts; `null` when none was thrown. */
  natural: number | null;
  /** The d20 and the bonuses; `null` when none was thrown. */
  total: number | null;
}

/** A d20 test, from its request to its result. Plain data. */
export interface D20Test {
  kind: D20Kind;
  /** The id of the creature that rolls. */
  creature: string;
  ability: Ability;
  /** The DC, or the AC for an attack; `null` when there is nothing to beat. */
  difficulty: number | null;
  /** What gives advantage. One source is as good as several. */
  advantage: string[];
  /** What gives disadvantage; it cancels advantage, whatever their numbers. */
  disadvantage: string[];
  bonuses: Bonus[];
  /** Decides the test in place of the roll. */
  automatic: 'success' | 'failure' | null;
  /** The lowest d20 that makes a hit critical. */
  criticalFrom: number;
  /** The d20s thrown. */
  rolls: number[];
  /** `null` until the test is resolved. */
  result: D20Result | null;
}

/** What a test starts from; the rest has a default. */
export type D20Request = Pick<D20Test, 'kind' | 'creature' | 'ability'> &
  Partial<Omit<D20Test, 'rolls' | 'result'>>;

export type DamageType =
  | 'acid'
  | 'bludgeoning'
  | 'cold'
  | 'fire'
  | 'force'
  | 'lightning'
  | 'necrotic'
  | 'piercing'
  | 'poison'
  | 'psychic'
  | 'radiant'
  | 'slashing'
  | 'thunder';
