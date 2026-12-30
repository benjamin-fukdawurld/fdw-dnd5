import type { ActiveEffect } from './types.js';

/** The effects that no other one suppresses; the same list without any. */
export function activeEffects(
  effects: readonly ActiveEffect[],
): readonly ActiveEffect[] {
  const suppressed = effects.flatMap(
    ({ modifiers }) => modifiers.suppresses ?? [],
  );
  return suppressed.length === 0
    ? effects
    : effects.filter(({ id }) => !suppressed.includes(id));
}
