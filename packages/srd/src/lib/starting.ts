import type { Choice, Grants } from '@fdw-dnd5/character';
import type { ItemId } from '../items.js';

const GP = 100;

type Owned = Partial<Record<ItemId, number>>;

/** Some items and gold pieces, to choose among others. */
export const outfit = (
  gold: number,
  items: Owned = {},
  more: Pick<Grants, 'choices' | 'itemsPicked'> = {},
): Grants => ({ money: gold * GP, items, ...more });

/** What an origin or a class lets start with: `a`, `b`, and `c` for some. */
export const equipment = (...outfits: readonly Grants[]): Choice => ({
  id: 'equipment',
  kind: 'option',
  options: Object.fromEntries(
    outfits.map((grants, index) => ['abc'[index], grants]),
  ),
});

/** One of these items. */
export const oneOf = (id: string, items: readonly ItemId[]): Choice => ({
  id,
  kind: 'option',
  options: Object.fromEntries(
    items.map((item) => [item, { items: { [item]: 1 } }]),
  ),
});

export const HOLY_SYMBOL = oneOf('holy-symbol', [
  'amulet',
  'emblem',
  'reliquary',
]);
