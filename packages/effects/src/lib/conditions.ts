import { activeEffects } from './suppression.js';
import type { ActiveCondition, ActiveEffect, Bearer } from './types.js';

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

/** Those that magic does not give to who is `unhindered`. */
const HINDERING: readonly Condition[] = ['paralyzed', 'restrained'];

/** Whether an effect comes from a spell. */
export function isMagical({
  level,
  heldBy,
}: Pick<ActiveEffect, 'level' | 'heldBy'>): boolean {
  return level !== undefined || heldBy !== undefined;
}

/**
 * Every condition of a creature, once for each effect that gives it, but those
 * that another effect keeps from doing anything.
 */
export function conditionsOf({ effects }: Bearer): ActiveCondition[] {
  const active = activeEffects(effects);
  const idle = active.flatMap(({ modifiers: { wards = [], voids = [] } }) => [
    ...wards,
    ...voids,
  ]);
  const isFree = active.some(({ modifiers }) => modifiers.unhindered);
  return active.flatMap((effect) => {
    const { conditions, source, until } = effect;
    const spared = isFree && isMagical(effect) ? HINDERING : [];
    return conditions
      .filter(
        (condition) => !idle.includes(condition) && !spared.includes(condition),
      )
      .map((condition) => ({ condition, source, until }));
  });
}

export function hasCondition(
  bearer: Bearer,
  ...any: readonly Condition[]
): boolean {
  return conditionsOf(bearer).some(({ condition }) => any.includes(condition));
}

/** Can take no action, bonus action or reaction, whatever the condition. */
export function isIncapacitated(bearer: Bearer): boolean {
  return hasCondition(bearer, ...INCAPACITATING);
}
