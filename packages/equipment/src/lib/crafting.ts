import type { Creature } from '@fdw-dnd5/character';
import { addItem, countOf, type Inventory } from './inventory.js';
import { findItem, priceOf, type Item, type Items } from './items.js';
import { pay } from './money.js';

/** In a day of work. */
const HOURS = 8;
/** What one makes in a day, in copper pieces. */
const DAILY_WORK = 1000;

/** What it takes to make an item, or a bundle of it. */
export interface Crafting {
  /** Any of these tools. */
  tools: readonly string[];
  /** What the raw materials cost, in copper pieces. */
  materials: number;
  /** Of work, 8 a day; the days need not follow each other. */
  hours: number;
}

/** What it takes, for one or more who work together; `null` without a way. */
export function craftingOf(item: Item, crafters = 1): Crafting | null {
  if (!item.crafting) return null;
  if (!Number.isInteger(crafters) || crafters < 1) {
    throw new Error(`Invalid number of crafters: ${crafters}`);
  }
  const { tools, days = Math.ceil(item.cost / DAILY_WORK) } = item.crafting;
  return {
    tools,
    materials: Math.floor(priceOf(item) / 2),
    hours: (days * HOURS) / crafters,
  };
}

/**
 * Makes an item, or a bundle of it, in the inventory that pays for the raw
 * materials; the time is up to the game. Throws without a tool that all of the
 * crafters are proficient with, or without the money.
 */
export function craft(
  inventory: Inventory,
  items: Items,
  id: string,
  crafters: readonly Pick<Creature, 'id' | 'tools'>[],
): { inventory: Inventory; hours: number } {
  const item = findItem(items, id);
  const crafting = craftingOf(item, crafters.length);
  if (!crafting) throw new Error(`"${id}" cannot be made`);
  const owned = crafting.tools.filter((tool) => countOf(inventory, tool) > 0);
  if (owned.length === 0) throw new Error(`No tool to make "${id}"`);
  const able = owned.some((tool) =>
    crafters.every(({ tools = [] }) => tools.includes(tool)),
  );
  if (!able) throw new Error(`Not everyone can make "${id}"`);
  const purse = pay(inventory.purse, crafting.materials);
  return {
    inventory: addItem({ ...inventory, purse }, items, id, item.bundle ?? 1),
    hours: crafting.hours,
  };
}
