import { sizeGap, sizeOf } from '@fdw-dnd5/character';
import { hasCondition, modifiersOf } from '@fdw-dnd5/effects';
import { formOf, isUnhindered, ownSpeed } from './conditions.js';
import { findCombatant } from './state.js';
import type { CombatState, Combatant, Movement } from './types.js';

export interface MoveOptions {
  /** Walks by default. */
  movement?: Movement;
  /**
   * In a difficult terrain; or how many feet more each foot takes, through
   * thorns.
   */
  difficult?: boolean | number;
  /** The id of a creature it grapples, and takes along. */
  dragging?: string;
}

/**
 * What it takes to move by some feet, and the speed it is taken from: that of
 * the movement, or the walking one without it. For what refuses the move, see
 * `Combat.move`.
 */
export function movementCost(
  { combatants }: Pick<CombatState, 'combatants'>,
  id: string,
  feet: number,
  { movement = 'walk', difficult = false, dragging }: MoveOptions = {},
): { needed: number; speed: Movement } {
  const mover = findCombatant({ combatants }, id);
  const own = movement === 'walk' || ownSpeed(mover, movement) > 0;
  const terrain =
    typeof difficult === 'number'
      ? difficult
      : Number(difficult && !isUnhindered(mover));
  const extra = [
    hasCondition(mover, 'prone'),
    // The speed is there to do without this.
    !own,
    dragging !== undefined &&
      isHeavy(mover, findCombatant({ combatants }, dragging)),
  ].filter(Boolean).length;
  return {
    needed: feet * (1 + terrain + extra),
    speed: own ? movement : 'walk',
  };
}

/** Whether dragging a creature slows down who grapples it. */
function isHeavy(grappler: Combatant, dragged: Combatant): boolean {
  const gap = sizeGap(formOf(grappler), formOf(dragged));
  if (gap >= 0 && modifiersOf(grappler.effects, 'dragsFreely').some(Boolean)) {
    return false;
  }
  return sizeOf(formOf(dragged)) !== 'tiny' && gap < 2;
}
