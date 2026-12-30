import { SIZES, sizeOf, type Creature } from '@fdw-dnd5/character';
import { pounds } from './items.js';

const OVERLOADED_SPEED = 5;
const TEAM = 5;

/** What a creature can move, in pounds. */
export interface Capacity {
  carry: number;
  /** The most it can drag, lift or push. */
  drag: number;
}

/** From the strength and the size of a creature. */
export function carryingCapacity(
  creature: Pick<Creature, 'abilities' | 'size' | 'carrySizes'>,
): Capacity {
  const rank = Math.min(
    SIZES.length - 1,
    SIZES.indexOf(sizeOf(creature)) + (creature.carrySizes ?? 0),
  );
  // Small and medium creatures carry the same; then, each size doubles it.
  const factor = rank === 0 ? 7.5 : 15 * 2 ** Math.max(0, rank - 2);
  const carry = creature.abilities.strength * factor;
  return { carry, drag: carry * 2 };
}

/** `overloaded` moves by 5 feet at most, `stuck` not at all. */
export type Load = 'free' | 'overloaded' | 'stuck';

/** How a weight, in pounds, slows down who moves it. */
export function loadOf(weight: number, { carry, drag }: Capacity): Load {
  if (weight <= carry) return 'free';
  return weight <= drag ? 'overloaded' : 'stuck';
}

/** What is left of a speed, in feet, with a load. */
export function loadedSpeed(speed: number, load: Load): number {
  if (load === 'free') return speed;
  return load === 'overloaded' ? Math.min(speed, OVERLOADED_SPEED) : 0;
}

/**
 * What a team pulls on wheels or on a sled, in pounds, the vehicle included:
 * five times what its animals carry together.
 */
export function teamCapacity(...carried: readonly number[]): number {
  return pounds(TEAM * carried.reduce((sum, carry) => sum + carry, 0));
}
