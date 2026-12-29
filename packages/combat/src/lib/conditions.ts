import type { ActiveCondition, Combatant, Status, Until } from './types.js';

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

const MOTIONLESS: readonly Condition[] = [
  'grappled',
  'paralyzed',
  'petrified',
  'restrained',
  'unconscious',
];

const MAX_EXHAUSTION = 6;

type WithConditions = Pick<Status, 'conditions'>;

export function hasCondition(
  { conditions }: WithConditions,
  ...any: readonly Condition[]
): boolean {
  return conditions.some(({ condition }) => any.includes(condition));
}

/** Can take no action, bonus action or reaction, whatever the condition. */
export function isIncapacitated(combatant: WithConditions): boolean {
  return hasCondition(combatant, ...INCAPACITATING);
}

/** The speed, in feet, with what the conditions and exhaustion take away. */
export function currentSpeed(
  combatant: Pick<Combatant, 'conditions' | 'exhaustion' | 'speed'>,
): number {
  if (hasCondition(combatant, ...MOTIONLESS)) return 0;
  return Math.max(0, combatant.speed - 5 * combatant.exhaustion);
}

/**
 * Adds a condition, unless the combatant is immune. The same one from the same
 * source is replaced. Falling unconscious also makes prone and empties the
 * hands.
 */
export function addCondition(
  combatant: Combatant,
  {
    condition,
    source = null,
    until = null,
  }: Pick<ActiveCondition, 'condition'> & Partial<ActiveCondition>,
): Combatant {
  if (
    combatant.defenses.conditions.includes(condition) ||
    (condition === 'poisoned' && hasCondition(combatant, 'petrified'))
  ) {
    return combatant;
  }
  const added: Combatant = {
    ...combatant,
    conditions: [
      ...combatant.conditions.filter(
        (other) => other.condition !== condition || other.source !== source,
      ),
      { condition, source, until },
    ],
  };
  return condition === 'unconscious'
    ? addCondition({ ...added, wielded: [] }, { condition: 'prone', source })
    : added;
}

/** Removes a condition: all of it, or only what comes from `source`. */
export function removeCondition(
  combatant: Combatant,
  condition: Condition,
  source?: string | null,
): Combatant {
  return {
    ...combatant,
    conditions: combatant.conditions.filter(
      (other) =>
        other.condition !== condition ||
        (source !== undefined && other.source !== source),
    ),
  };
}

/**
 * Removes the conditions that end at this point. One that waits for the turn
 * of a creature that is gone ends with the round.
 */
export function expireConditions(
  combatant: Combatant,
  { id, round, phase }: Until,
): Combatant {
  const conditions = combatant.conditions.filter(
    ({ until }) =>
      !until ||
      (round <= until.round &&
        !(
          round === until.round &&
          id === until.id &&
          (phase === until.phase || phase === 'end')
        )),
  );
  return conditions.length === combatant.conditions.length
    ? combatant
    : { ...combatant, conditions };
}

/** Adds levels of exhaustion, or removes some; the sixth one kills. */
export function exhaust(combatant: Combatant, levels = 1): Combatant {
  if (!Number.isInteger(levels)) {
    throw new Error(`Invalid levels of exhaustion: ${levels}`);
  }
  const exhaustion = Math.min(
    MAX_EXHAUSTION,
    Math.max(0, combatant.exhaustion + levels),
  );
  if (exhaustion < MAX_EXHAUSTION) return { ...combatant, exhaustion };
  return {
    ...combatant,
    exhaustion,
    dead: true,
    hitPoints: { ...combatant.hitPoints, current: 0, temporary: 0 },
  };
}
