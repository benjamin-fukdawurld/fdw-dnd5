import { hasCondition, modifiersOf, type Bearer } from '@fdw-dnd5/effects';
import type { Status } from './types.js';

/**
 * Whether a creature sees another one, at a distance in feet, with what the
 * conditions and the senses say. Blindsight needs no eyes, and truesight sees
 * the invisible. Light and obstacles are up to the game.
 */
export function canSee(
  seer: Pick<Status, 'effects' | 'senses'>,
  seen: Bearer,
  distance: number,
): boolean {
  const { blindsight = 0, truesight = 0 } = seer.senses;
  if (blindsight >= distance) return true;
  if (hasCondition(seer, 'blinded')) return false;
  return (
    truesight >= distance ||
    !hasCondition(seen, 'invisible') ||
    modifiersOf(seer.effects, 'seesInvisible').some(Boolean)
  );
}
