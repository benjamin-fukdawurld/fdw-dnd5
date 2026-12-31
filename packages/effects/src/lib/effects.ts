import { SIZES } from '@fdw-dnd5/character';
import { CONDITIONS } from './conditions.js';
import { isTurnPoint, toTime, toTurns } from './duration.js';
import { activeEffects } from './suppression.js';
import type {
  ActiveEffect,
  EffectInput,
  EndingEvent,
  Modifiers,
  NumericModifier,
  TurnPoint,
} from './types.js';

type Effects = readonly ActiveEffect[];

const NUMERIC: readonly NumericModifier[] = [
  'armorClass',
  'armored',
  'exhaustion',
  'grows',
  'maximum',
  'speed',
  'wounds',
];

/** What an event includes: a long rest gives what a short one does. */
export function eventsWithin(event: EndingEvent): EndingEvent[] {
  return event === 'long-rest' ? ['short-rest', 'long-rest'] : [event];
}

/** An effect with a default for what is left out, checked. */
export function createEffect({
  id,
  source = null,
  until = null,
  endsOn = [],
  save = null,
  potency = 0,
  conditions = [],
  modifiers = {},
  heldBy,
  level,
  leaves,
  data = {},
}: EffectInput): ActiveEffect {
  const invalid = (what: string, value: unknown) =>
    new Error(`Invalid ${what} of "${id}": ${value}`);
  if (until) {
    const count = isTurnPoint(until) ? until.round : until.seconds;
    if (!Number.isInteger(count) || count < 1) throw invalid('end', count);
  }
  if (save && !Number.isInteger(save.difficulty)) {
    throw invalid('difficulty', save.difficulty);
  }
  if (level !== undefined && !(Number.isInteger(level) && level >= 0)) {
    throw invalid('level', level);
  }
  if (!Number.isFinite(potency)) throw invalid('potency', potency);
  for (const condition of conditions) {
    if (!CONDITIONS.includes(condition)) throw invalid('condition', condition);
  }
  for (const name of NUMERIC) {
    const value = modifiers[name];
    if (value !== undefined && !Number.isInteger(value)) {
      throw invalid(name, value);
    }
  }
  const { size, senses, speeds, onlySpeeds } = modifiers;
  if (size !== undefined && !SIZES.includes(size)) throw invalid('size', size);
  for (const [name, feet] of [senses, speeds, onlySpeeds].flatMap((changes) =>
    Object.entries(changes ?? {}),
  )) {
    if (feet !== 'walk' && !(Number.isInteger(feet) && feet >= 0)) {
      throw invalid(name, feet);
    }
  }
  return {
    id,
    source,
    until,
    endsOn,
    save,
    potency,
    conditions,
    modifiers,
    ...(heldBy !== undefined && { heldBy }),
    ...(level !== undefined && { level }),
    ...(leaves && { leaves }),
    data,
  };
}

const sameList = <T>(effects: readonly T[], kept: T[]): T[] =>
  kept.length === effects.length ? (effects as T[]) : kept;

/** Adds an effect. The same one from the same source is replaced. */
export function addEffect(
  effects: Effects,
  effect: ActiveEffect,
): ActiveEffect[] {
  return [...removeEffect(effects, effect.id, effect.source), effect];
}

/** Removes an effect: all of it, or only what comes from `source`. */
export function removeEffect(
  effects: Effects,
  id: string,
  source?: string | null,
): ActiveEffect[] {
  return sameList(
    effects,
    effects.filter(
      (other) =>
        other.id !== id || (source !== undefined && other.source !== source),
    ),
  );
}

/**
 * The effects that count. Of those of one name, only the strongest does, or
 * the latest of equals; the others wait for it to end. With `bySource`, each
 * source has its own, as for a mark that helps only who put it.
 */
export function applyingEffects(
  effects: Effects,
  { bySource = false }: { bySource?: boolean } = {},
): ActiveEffect[] {
  const active = activeEffects(effects);
  return active.filter(
    (effect, index) =>
      !active.some(
        (other, rank) =>
          other !== effect &&
          other.id === effect.id &&
          (!bySource || other.source === effect.source) &&
          (other.potency > effect.potency ||
            (other.potency === effect.potency && rank > index)),
      ),
  );
}

/** What the effects that count say of a modifier, the latest one last. */
export function modifiersOf<K extends keyof Modifiers>(
  effects: Effects,
  name: K,
): NonNullable<Modifiers[K]>[] {
  return applyingEffects(effects).flatMap(({ modifiers }) => {
    const value = modifiers[name];
    // In a list of its own: some are lists themselves.
    return value === undefined ? [] : [value as NonNullable<Modifiers[K]>];
  });
}

/** What the effects that count add to a number. */
export function sumModifiers(effects: Effects, name: NumericModifier): number {
  return modifiersOf(effects, name).reduce((sum, value) => sum + value, 0);
}

/**
 * Removes the effects that end at this point of a fight, or whatever has an
 * end. One that waits for the turn of a creature that is gone ends with the
 * round.
 */
export function expireEffects<T extends Pick<ActiveEffect, 'id' | 'until'>>(
  effects: readonly T[],
  { id, round, phase }: TurnPoint,
): T[] {
  return sameList(
    effects,
    effects.filter((effect) => {
      const { until } = effect;
      if (!until) return true;
      if (!isTurnPoint(until)) {
        throw new Error(`"${effect.id}" ends in seconds, not in turns`);
      }
      return (
        round <= until.round &&
        !(
          round === until.round &&
          id === until.id &&
          (phase === until.phase || phase === 'end')
        )
      );
    }),
  );
}

/** Lets time go by outside of a fight. */
export function elapseEffects(
  effects: Effects,
  seconds: number,
): ActiveEffect[] {
  if (!Number.isInteger(seconds) || seconds < 0) {
    throw new Error(`Invalid time: ${seconds}`);
  }
  return effects.flatMap((effect) => {
    const { until } = effect;
    if (!until) return [effect];
    if (isTurnPoint(until)) {
      throw new Error(`"${effect.id}" ends in turns, not in seconds`);
    }
    const left = until.seconds - seconds;
    return left > 0 ? [{ ...effect, until: { seconds: left } }] : [];
  });
}

/** Removes the effects that this event ends. */
export function endEffectsOn(
  effects: Effects,
  event: EndingEvent,
): ActiveEffect[] {
  const events = eventsWithin(event);
  return sameList(
    effects,
    effects.filter(({ endsOn }) => !endsOn.some((on) => events.includes(on))),
  );
}

/** Counts in turns what was counted in seconds, when a fight starts. */
export function effectsInTurns(
  effects: Effects,
  now: Omit<TurnPoint, 'phase'>,
): ActiveEffect[] {
  return effects.map((effect) =>
    effect.until ? { ...effect, until: toTurns(effect.until, now) } : effect,
  );
}

/**
 * Counts in seconds what was counted in turns, when a fight ends in `round`.
 * What had less than a round left is over.
 */
export function effectsInTime(effects: Effects, round: number): ActiveEffect[] {
  return effects.flatMap((effect) => {
    if (!effect.until) return [effect];
    const until = toTime(effect.until, round);
    return until ? [{ ...effect, until }] : [];
  });
}
