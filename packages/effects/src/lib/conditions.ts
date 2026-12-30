import { activeEffects } from './suppression.js';
import type { ActiveCondition, Bearer } from './types.js';

/** The conditions, except exhaustion, which has levels. */
export const CONDITIONS = [
  'blinded',
  'charmed',
  'deafened',
  'frightened',
  'grappled',
  'incapacitated',
  'invisible',
  'paralyzed',
  'petrified',
  'poisoned',
  'prone',
  'restrained',
  'stunned',
  'unconscious',
] as const;

export type Condition = (typeof CONDITIONS)[number];

const INCAPACITATING: readonly Condition[] = [
  'incapacitated',
  'paralyzed',
  'petrified',
  'stunned',
  'unconscious',
];

/** Every condition of a creature, once for each effect that gives it. */
export function conditionsOf({ effects }: Bearer): ActiveCondition[] {
  return activeEffects(effects).flatMap(({ conditions, source, until }) =>
    conditions.map((condition) => ({ condition, source, until })),
  );
}

export function hasCondition(
  { effects }: Bearer,
  ...any: readonly Condition[]
): boolean {
  return activeEffects(effects).some(({ conditions }) =>
    conditions.some((condition) => any.includes(condition)),
  );
}

/** Can take no action, bonus action or reaction, whatever the condition. */
export function isIncapacitated(bearer: Bearer): boolean {
  return hasCondition(bearer, ...INCAPACITATING);
}
