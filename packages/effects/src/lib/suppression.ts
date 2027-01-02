import type { ActiveEffect } from './types.js';

/** Whether an effect comes from a spell. */
export function isMagical({
  level,
  heldBy,
}: Pick<ActiveEffect, 'level' | 'heldBy'>): boolean {
  return level !== undefined || heldBy !== undefined;
}

/** Whether another effect keeps the magic on a creature from doing anything. */
export function isQuelled(effects: readonly ActiveEffect[]): boolean {
  return effects.some(({ modifiers }) => modifiers.quells);
}

/** The effects that no other one suppresses; the same list without any. */
export function activeEffects(
  all: readonly ActiveEffect[],
): readonly ActiveEffect[] {
  const effects = isQuelled(all)
    ? all.filter((effect) => effect.modifiers.quells || !isMagical(effect))
    : all;
  const suppressed = effects.flatMap(
    ({ modifiers }) => modifiers.suppresses ?? [],
  );
  return suppressed.length === 0
    ? effects
    : effects.filter(({ id }) => !suppressed.includes(id));
}
