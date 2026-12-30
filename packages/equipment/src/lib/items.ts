import { checkAmount } from './money.js';

export type ItemCategory =
  | 'weapon'
  | 'armor'
  | 'shield'
  | 'ammunition'
  | 'tool'
  /** What a spellcaster channels magic through. */
  | 'focus'
  /** Several items sold together, to be unpacked. */
  | 'pack'
  | 'gear';

/** What a container takes. The rules only limit the pounds and the items. */
export interface Holds {
  pounds?: number;
  /** Only these items, and how many of each when alone in there. */
  only?: Readonly<Record<string, number>>;
  /** For the game to judge: no item has a volume. */
  cubicFeet?: number;
  /** Of liquid. */
  pints?: number;
}

/** A kind of object, that one can own and carry. Plain data. */
export interface Item {
  id: string;
  category: ItemCategory;
  /** In copper pieces. */
  cost: number;
  /** In pounds. */
  weight: number;
  /**
   * How many are sold together, as 20 arrows: `cost` and `weight` are for all
   * of them. 1 by default.
   */
  bundle?: number;
  holds?: Holds;
  /** What a pack is made of. */
  contents?: Readonly<Record<string, number>>;
  /** Keeps its whole value when sold, as a gem does. */
  valuable?: boolean;
  /** The weapon it can also be used as: a staff that channels magic. */
  usableAs?: string;
  /** What it takes to make one; without it, up to the game. */
  crafting?: {
    /** Any of these tools. */
    tools: readonly string[];
    /** Instead of what the price says. */
    days?: number;
  };
}

/** The kinds of objects of a game, by id. */
export type Items = Readonly<Record<string, Item>>;

/** One kind of object; throws on an unknown id. */
export function findItem(items: Items, id: string): Item {
  if (!Object.hasOwn(items, id)) throw new Error(`Unknown item "${id}"`);
  return items[id];
}

/** Pounds, without the noise of the fractions. */
export function pounds(weight: number): number {
  return Math.round(weight * 1000) / 1000;
}

/** What some of an item weigh, in pounds. */
export function weightOf({ weight, bundle = 1 }: Item, count = 1): number {
  return pounds((weight * count) / bundle);
}

/** What some of an item cost, in copper pieces; throws on part of a bundle. */
export function priceOf({ id, cost, bundle = 1 }: Item, count = bundle) {
  checkAmount(`count of ${id}`, count, 1);
  if (count % bundle !== 0) {
    throw new Error(`"${id}" is sold by ${bundle}, not ${count}`);
  }
  return (cost * count) / bundle;
}

/**
 * What some of an item sell for, in copper pieces: half of their cost, or all
 * of it for a valuable.
 */
export function saleValue(
  { id, cost, valuable, bundle = 1 }: Item,
  count = 1,
): number {
  checkAmount(`count of ${id}`, count, 1);
  return Math.floor((cost * count) / bundle / (valuable ? 1 : 2));
}

/** An armor made for a mount: four times the price, twice the weight. */
export function barding(armor: Item): Item {
  return {
    ...armor,
    id: `${armor.id}-barding`,
    cost: armor.cost * 4,
    weight: armor.weight * 2,
  };
}
