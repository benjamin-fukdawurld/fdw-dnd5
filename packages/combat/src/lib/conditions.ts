import {
  SIZES,
  sizeOf,
  type Creature,
  type Sense,
  type Senses,
} from '@fdw-dnd5/character';
import { armorBurden, loadedSpeed } from '@fdw-dnd5/equipment';
import {
  CONDITIONS,
  addEffect,
  applyingEffects,
  createEffect,
  hasCondition,
  isIncapacitated,
  isMagical,
  modifiersOf,
  removeEffect,
  sumModifiers,
  type ActiveEffect,
  type Bearer,
  type Condition,
  type Denied,
  type EffectInput,
} from '@fdw-dnd5/effects';
import type { Combatant, Movement } from './types.js';

const MOTIONLESS: readonly Condition[] = [
  'grappled',
  'paralyzed',
  'petrified',
  'restrained',
  'unconscious',
];

const MAX_EXHAUSTION = 6;

/** A creature with the size and the senses that its effects give it. */
export function formOf({
  creature,
  effects,
}: Pick<Combatant, 'creature'> & Bearer): Creature {
  const size = modifiersOf(effects, 'size').at(-1);
  const gained = modifiersOf(effects, 'senses');
  const grows = sumModifiers(effects, 'grows');
  if (size === undefined && gained.length === 0 && grows === 0) return creature;
  const senses: Senses = { ...creature.senses };
  for (const [sense, feet] of gained.flatMap((more) => Object.entries(more))) {
    senses[sense as Sense] = Math.max(senses[sense as Sense] ?? 0, feet);
  }
  if (size === undefined && grows === 0) return { ...creature, senses };
  const rank = SIZES.indexOf(size ?? sizeOf(creature)) + grows;
  const last = SIZES.length - 1;
  return {
    ...creature,
    size: SIZES[Math.min(last, Math.max(0, rank))],
    senses,
  };
}

/** The effect that keeps a creature from doing something, if there is one. */
export function deniedBy({ effects }: Bearer, what: Denied): string | null {
  return (
    applyingEffects(effects).find(({ modifiers }) =>
      modifiers.denies?.includes(what),
    )?.id ?? null
  );
}

/** Whether a creature is on another plane, out of reach of the others. */
export function isAway({ effects }: Bearer): boolean {
  return modifiersOf(effects, 'away').some(Boolean);
}

/** Whether two creatures are out of reach of each other, on two planes. */
export function isApart(a: Bearer, b: Bearer): boolean {
  if (a === b) return false;
  const isAlone = ({ effects }: Bearer) =>
    modifiersOf(effects, 'away').includes('alone');
  return isAway(a) !== isAway(b) || isAlone(a) || isAlone(b);
}

/** The speed of a movement before what changes it; 0 without one. */
export function ownSpeed(
  { speed, speeds, effects }: Pick<Combatant, 'speed' | 'speeds'> & Bearer,
  movement: Movement,
): number {
  const only = modifiersOf(effects, 'onlySpeeds').at(-1);
  if (only) {
    const feet = movement === 'walk' ? 0 : (only[movement] ?? 0);
    return feet === 'walk' ? speed : feet;
  }
  if (movement === 'walk') return speed;
  const gained = modifiersOf(effects, 'speeds').map((more) => {
    const feet = more[movement] ?? 0;
    return feet === 'walk' ? speed : feet;
  });
  return Math.max(speeds[movement] ?? 0, ...gained);
}

/**
 * The speed, in feet, with what the effects, the armor, the load and exhaustion
 * change; 0 for a movement that the creature has no speed for.
 */
export function currentSpeed(
  combatant: Pick<
    Combatant,
    'creature' | 'gear' | 'exhaustion' | 'overloaded' | 'speed' | 'speeds'
  > &
    Bearer,
  movement: Movement = 'walk',
): number {
  const { creature, gear, effects, exhaustion, overloaded } = combatant;
  // Magic does not slow down who is unhindered.
  const slowing = isUnhindered(combatant)
    ? effects.filter((effect) => !isMagical(effect))
    : effects;
  if (
    hasCondition(combatant, ...MOTIONLESS) ||
    modifiersOf(slowing, 'stops').some(Boolean)
  ) {
    return 0;
  }
  const speed = ownSpeed(combatant, movement);
  if (speed === 0) return 0;
  const gained = modifiersOf(effects, 'speed').filter((feet) => feet > 0);
  const lost = modifiersOf(slowing, 'speed').filter((feet) => feet < 0);
  const changed =
    speed +
    [...gained, ...lost].reduce((sum, feet) => sum + feet, 0) -
    armorBurden(creature, gear) -
    5 * exhaustion;
  const hasted = modifiersOf(effects, 'doublesSpeed').some(Boolean) ? 2 : 1;
  const slowed = modifiersOf(slowing, 'halvesSpeed').some(Boolean) ? 2 : 1;
  return loadedSpeed(
    Math.floor((Math.max(0, changed) * hasted) / slowed),
    overloaded ? 'overloaded' : 'free',
  );
}

/** Whether neither the terrain nor magic slows down a creature. */
export function isUnhindered({ effects }: Bearer): boolean {
  return modifiersOf(effects, 'unhindered').some(Boolean);
}

/**
 * Whether a flying creature stays in the air. The game, which knows who is up
 * there, makes it `fall` otherwise.
 */
export function staysAloft(combatant: Combatant): boolean {
  if (combatant.dead) return false;
  if (
    combatant.speeds.hover ||
    modifiersOf(combatant.effects, 'hovers').some(Boolean)
  ) {
    return true;
  }
  return (
    !isIncapacitated(combatant) &&
    !hasCondition(combatant, 'prone') &&
    currentSpeed(combatant, 'fly') > 0
  );
}

/**
 * Puts an effect on a combatant, without the conditions it is immune to. The
 * same one from the same source is replaced. Falling unconscious also makes
 * prone and empties the hands.
 */
export function applyEffect(
  combatant: Combatant,
  input: EffectInput,
): Combatant {
  const effect = createEffect(input);
  const warded = modifiersOf(combatant.effects, 'wards').flat();
  const conditions = effect.conditions.filter(
    (condition) =>
      !warded.includes(condition) &&
      !combatant.defenses.conditions.includes(condition) &&
      !(condition === 'poisoned' && hasCondition(combatant, 'petrified')),
  );
  const affected: Combatant = {
    ...combatant,
    effects: addEffect(combatant.effects, { ...effect, conditions }),
  };
  return conditions.includes('unconscious')
    ? addCondition(
        { ...affected, wielded: [] },
        { condition: 'prone', source: effect.source },
      )
    : affected;
}

/** Ends an effect: all of it, or only what comes from `source`. */
export function endEffect(
  combatant: Combatant,
  id: string,
  source?: string | null,
): Combatant {
  return withEffects(combatant, removeEffect(combatant.effects, id, source));
}

/** The same combatant when its effects have not changed. */
export function withEffects(
  combatant: Combatant,
  effects: Combatant['effects'],
): Combatant {
  return effects === combatant.effects ? combatant : { ...combatant, effects };
}

/** Adds a condition by itself, as an effect of its name. */
export function addCondition(
  combatant: Combatant,
  {
    condition,
    source = null,
    until = null,
    endsOn = [],
    data = {},
  }: { condition: Condition } & Partial<
    Pick<ActiveEffect, 'source' | 'until' | 'endsOn' | 'data'>
  >,
): Combatant {
  const affected = applyEffect(combatant, {
    id: condition,
    source,
    until,
    endsOn,
    data,
    conditions: [condition],
  });
  // Immune: an effect without its condition would be nothing.
  return affected.effects.some(
    ({ id, conditions }) => id === condition && conditions.length === 0,
  )
    ? combatant
    : affected;
}

/**
 * Removes a condition: all of it, or only what comes from `source`. An effect
 * that gave it goes on with the rest.
 */
export function removeCondition(
  combatant: Combatant,
  condition: Condition,
  source?: string | null,
): Combatant {
  const effects = combatant.effects.flatMap((effect) => {
    if (
      !effect.conditions.includes(condition) ||
      (source !== undefined && effect.source !== source)
    ) {
      return [effect];
    }
    const conditions = effect.conditions.filter((other) => other !== condition);
    return isAlone(effect.id) ? [] : [{ ...effect, conditions }];
  });
  return { ...combatant, effects };
}

/** Whether an effect is only the condition of its name. */
function isAlone(id: string): boolean {
  return (CONDITIONS as readonly string[]).includes(id);
}

/**
 * Adds levels of exhaustion, or removes some, but not those that an effect
 * keeps; the sixth one kills.
 */
export function exhaust(combatant: Combatant, levels = 1): Combatant {
  if (!Number.isInteger(levels)) {
    throw new Error(`Invalid levels of exhaustion: ${levels}`);
  }
  const kept = Math.min(
    combatant.exhaustion,
    sumModifiers(combatant.effects, 'exhaustion'),
  );
  const exhaustion = Math.min(
    MAX_EXHAUSTION,
    Math.max(0, kept, combatant.exhaustion + levels),
  );
  if (exhaustion < MAX_EXHAUSTION) return { ...combatant, exhaustion };
  return {
    ...combatant,
    exhaustion,
    dead: true,
    hitPoints: { ...combatant.hitPoints, current: 0, temporary: 0 },
  };
}
