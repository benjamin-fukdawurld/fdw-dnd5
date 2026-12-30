import { abilityModifier } from '@fdw-dnd5/core';
import type { Creature } from './types.js';

export type JumpKind = 'long' | 'high';

/**
 * How far or how high a creature jumps, in feet. It takes a run-up of 10 feet;
 * from a standstill, it is half of that, rounded down.
 */
export function jumpDistance(
  { abilities: { strength } }: Pick<Creature, 'abilities'>,
  kind: JumpKind,
  { running = false }: { running?: boolean } = {},
): number {
  const full =
    kind === 'long' ? strength : Math.max(0, 3 + abilityModifier(strength));
  return running ? full : Math.floor(full / 2);
}
