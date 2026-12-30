import type { Bonus } from '@fdw-dnd5/core';

/** What stands between an attacker and its target. */
export type Cover = 'half' | 'three-quarters' | 'total';

const BONUS = { half: 2, 'three-quarters': 5 };

/**
 * What a cover adds to the armor class, and to the dexterity saving throws of
 * who is behind it. Nothing can target a creature behind a total cover.
 */
export function coverBonus(cover: Exclude<Cover, 'total'>): Bonus {
  return { label: `${cover} cover`, value: BONUS[cover] };
}
