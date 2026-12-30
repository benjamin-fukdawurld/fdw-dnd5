import { sizeGap } from '@fdw-dnd5/character';
import { hasCondition } from '@fdw-dnd5/effects';
import { formOf } from './conditions.js';
import type { CombatState } from './types.js';

type Combatants = Pick<CombatState, 'combatants'>;

/** The ids of those who ride a creature. */
export function ridersOf({ combatants }: Combatants, id: string): string[] {
  return Object.keys(combatants).filter(
    (other) => combatants[other].riding?.mount === id,
  );
}

/** Who directs a mount, on its own turn; `null` for an independent creature. */
export function controllerOf(
  { combatants }: Combatants,
  id: string,
): string | null {
  return (
    ridersOf({ combatants }, id).find(
      (rider) => combatants[rider].riding?.controlled,
    ) ?? null
  );
}

/** Whether a creature is able to carry another one, and free to. */
export function canCarry(
  { combatants }: Combatants,
  mount: string,
  rider: string,
): boolean {
  const steed = combatants[mount];
  const { dead, riding } = steed;
  return (
    !dead &&
    !hasCondition(steed, 'unconscious') &&
    !riding &&
    sizeGap(formOf(steed), formOf(combatants[rider])) >= 1 &&
    controllerOf({ combatants }, mount) === null &&
    ridersOf({ combatants }, rider).length === 0
  );
}
