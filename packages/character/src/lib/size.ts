import type { Creature } from './types.js';

/** The sizes of creatures, the smallest first. */
export const SIZES = [
  'tiny',
  'small',
  'medium',
  'large',
  'huge',
  'gargantuan',
] as const;

export type Size = (typeof SIZES)[number];

type Sized = Pick<Creature, 'size'>;

/** The size of a creature: medium, unless its sheet says otherwise. */
export function sizeOf({ size = 'medium' }: Sized): Size {
  return size;
}

/** How many sizes larger than `other` a creature is; negative if smaller. */
export function sizeGap(creature: Sized, other: Sized): number {
  return SIZES.indexOf(sizeOf(creature)) - SIZES.indexOf(sizeOf(other));
}
