import type { Creature } from '@fdw-dnd5/character';
import {
  findItem,
  pounds,
  priceOf,
  saleValue,
  weightOf,
  type Item,
  type Items,
} from './items.js';
import { carryingCapacity, loadOf, type Load } from './load.js';
import {
  addCoins,
  checkAmount,
  createPurse,
  pay,
  purseWeight,
  toCoins,
  type Purse,
} from './money.js';

/** Some of the same object, at the same place. */
export interface Stack {
  /** Its name in the inventory: the id of the item, then `backpack-2`… */
  key: string;
  /** The id of the item. */
  item: string;
  /** Always 1 for a container. */
  count: number;
  /** The key of the container it is in; `null` when worn, held or tied. */
  in: string | null;
}

/** What a creature, a mount or a chest has. Plain data. */
export interface Inventory {
  purse: Purse;
  stacks: Stack[];
}

/** Whether objects can be put in this item, and not only a liquid. */
export function isContainer({ holds }: Item): boolean {
  return (
    holds?.pounds !== undefined ||
    holds?.cubicFeet !== undefined ||
    holds?.only !== undefined
  );
}

/** Everything of an inventory, or what is in one of its containers. */
export function stacksIn(
  { stacks }: Pick<Inventory, 'stacks'>,
  container: string | null,
): Stack[] {
  return stacks.filter((stack) => stack.in === container);
}

/** One of the stacks; throws on an unknown key. */
export function findStack(
  { stacks }: Pick<Inventory, 'stacks'>,
  key: string,
): Stack {
  const stack = stacks.find((other) => other.key === key);
  if (!stack) throw new Error(`No "${key}" in the inventory`);
  return stack;
}

/** How many of an item there are, wherever they are. */
export function countOf(
  { stacks }: Pick<Inventory, 'stacks'>,
  item: string,
): number {
  return stacks.reduce(
    (sum, stack) => sum + (stack.item === item ? stack.count : 0),
    0,
  );
}

/** A stack and all that it contains, the containers first. */
function withContents(
  inventory: Pick<Inventory, 'stacks'>,
  key: string,
): Stack[] {
  return [
    findStack(inventory, key),
    ...stacksIn(inventory, key).flatMap((stack) =>
      withContents(inventory, stack.key),
    ),
  ];
}

const totalWeight = (stacks: readonly Stack[], items: Items): number =>
  pounds(
    stacks.reduce(
      (sum, { item, count }) => sum + weightOf(findItem(items, item), count),
      0,
    ),
  );

/** What a stack weighs with all that it contains, in pounds. */
export function stackWeight(
  inventory: Pick<Inventory, 'stacks'>,
  items: Items,
  key: string,
): number {
  return totalWeight(withContents(inventory, key), items);
}

/** What the whole weighs, coins included, in pounds. */
export function inventoryWeight(inventory: Inventory, items: Items): number {
  return pounds(
    totalWeight(inventory.stacks, items) + purseWeight(inventory.purse),
  );
}

/** How the inventory of a creature slows it down. */
export function inventoryLoad(
  creature: Pick<Creature, 'abilities' | 'size' | 'carrySizes'>,
  inventory: Inventory,
  items: Items,
): Load {
  return loadOf(inventoryWeight(inventory, items), carryingCapacity(creature));
}

/** Whether `weight` pounds more fit, there and in all that contains it. */
function bears(
  inventory: Inventory,
  items: Items,
  container: string,
  weight: number,
): boolean {
  for (let key: string | null = container; key !== null;) {
    const { item, in: outer }: Stack = findStack(inventory, key);
    const kind = findItem(items, item);
    const limit = kind.holds?.pounds ?? Infinity;
    const inside = stackWeight(inventory, items, key) - weightOf(kind);
    if (pounds(inside + weight) > limit) return false;
    key = outer;
  }
  return true;
}

/** Whether these fit in a container, `weight` being theirs with contents. */
function fits(
  inventory: Inventory,
  items: Items,
  container: string,
  { item, count, weight }: { item: string; count: number; weight: number },
): boolean {
  const bag = findItem(items, findStack(inventory, container).item);
  if (!isContainer(bag)) return false;
  const only = bag.holds?.only;
  if (only) {
    if (!Object.hasOwn(only, item)) return false;
    // Ten sheets of paper or five of parchment: half of each fills it too.
    const filled = stacksIn(inventory, container).reduce(
      (sum, stack) => sum + stack.count / only[stack.item],
      count / only[item],
    );
    if (pounds(filled) > 1) return false;
  }
  return bears(inventory, items, container, weight);
}

/**
 * How many more of an item fit in a container; `Infinity` without a limit, or
 * out of any container.
 */
export function roomFor(
  inventory: Inventory,
  items: Items,
  item: string,
  container: string | null,
): number {
  const kind = findItem(items, item);
  if (container === null) return Infinity;
  const allows = (count: number) =>
    fits(inventory, items, container, {
      item,
      count,
      weight: weightOf(kind, count),
    });
  if (!allows(1)) return 0;
  let most = 2;
  while (allows(most)) {
    if (most >= Number.MAX_SAFE_INTEGER / 2) return Infinity;
    most *= 2;
  }
  // `least` fits, `most` does not.
  let least = most / 2;
  while (most - least > 1) {
    const middle = Math.floor((least + most) / 2);
    if (allows(middle)) least = middle;
    else most = middle;
  }
  return least;
}

/** A key that no stack has yet. */
function freeKey(stacks: readonly Stack[], item: string): string {
  const taken = new Set(stacks.map(({ key }) => key));
  let key = item;
  for (let rank = 2; taken.has(key); rank += 1) key = `${item}-${rank}`;
  return key;
}

function put(
  stacks: readonly Stack[],
  kind: Item,
  count: number,
  container: string | null,
): Stack[] {
  if (isContainer(kind)) {
    const all = [...stacks];
    for (let index = 0; index < count; index += 1) {
      const key = freeKey(all, kind.id);
      all.push({ key, item: kind.id, count: 1, in: container });
    }
    return all;
  }
  const same = stacks.find(
    (stack) => stack.item === kind.id && stack.in === container,
  );
  if (same) {
    return stacks.map((stack) =>
      stack === same ? { ...stack, count: stack.count + count } : stack,
    );
  }
  const key = freeKey(stacks, kind.id);
  return [...stacks, { key, item: kind.id, count, in: container }];
}

function checkFit(
  inventory: Inventory,
  items: Items,
  container: string | null,
  load: { item: string; count: number; weight: number },
): void {
  if (container !== null && !fits(inventory, items, container, load)) {
    throw new Error(`No room for ${load.count} "${load.item}" in ${container}`);
  }
}

/** Adds some of an item, in a container or not; throws without the room. */
export function addItem(
  inventory: Inventory,
  items: Items,
  item: string,
  count = 1,
  container: string | null = null,
): Inventory {
  const kind = findItem(items, item);
  checkAmount(`count of ${item}`, count, 1);
  const weight = weightOf(kind, count);
  checkFit(inventory, items, container, { item, count, weight });
  return {
    ...inventory,
    stacks: put(inventory.stacks, kind, count, container),
  };
}

/** Takes some out of a stack, which must have as many; all of it by default. */
function takeOut(
  inventory: Inventory,
  key: string,
  count = findStack(inventory, key).count,
): Inventory {
  const stack = findStack(inventory, key);
  checkAmount(`count of ${key}`, count, 1);
  if (count > stack.count) {
    throw new Error(`Not enough of "${key}": ${stack.count} of ${count}`);
  }
  return {
    ...inventory,
    stacks: inventory.stacks.flatMap((other) => {
      if (other !== stack) return [other];
      const left = stack.count - count;
      return left > 0 ? [{ ...stack, count: left }] : [];
    }),
  };
}

/** Uses up or loses some of a stack; throws on a container with contents. */
export function removeItem(
  inventory: Inventory,
  key: string,
  count = 1,
): Inventory {
  if (stacksIn(inventory, key).length > 0) {
    throw new Error(`"${key}" is not empty`);
  }
  return takeOut(inventory, key, count);
}

/**
 * Puts some of a stack elsewhere in the same inventory, all of it by default.
 * A container goes with its contents.
 */
export function moveItem(
  inventory: Inventory,
  items: Items,
  key: string,
  container: string | null,
  count?: number,
): Inventory {
  const stack = findStack(inventory, key);
  if (stack.in === container) return inventory;
  const moved = withContents(inventory, key);
  if (moved.some((inside) => inside.key === container)) {
    throw new Error(`"${key}" cannot go in itself`);
  }
  const kind = findItem(items, stack.item);
  const amount = count ?? stack.count;
  const left = takeOut(inventory, key, amount);
  const weight = isContainer(kind)
    ? totalWeight(moved, items)
    : weightOf(kind, amount);
  checkFit(left, items, container, { item: kind.id, count: amount, weight });
  return {
    ...inventory,
    stacks: isContainer(kind)
      ? inventory.stacks.map((other) =>
          other === stack ? { ...stack, in: container } : other,
        )
      : put(left.stacks, kind, amount, container),
  };
}

/**
 * Gives some of a stack to another inventory: that of a friend, of a mount, or
 * the ground. A container goes with its contents.
 */
export function transfer(
  from: Inventory,
  to: Inventory,
  items: Items,
  key: string,
  {
    count,
    container = null,
  }: { count?: number; container?: string | null } = {},
): { from: Inventory; to: Inventory } {
  const stack = findStack(from, key);
  const kind = findItem(items, stack.item);
  const amount = count ?? stack.count;
  const left = takeOut(from, key, amount);
  if (!isContainer(kind)) {
    return { from: left, to: addItem(to, items, kind.id, amount, container) };
  }

  const moved = withContents(from, key);
  const weight = totalWeight(moved, items);
  checkFit(to, items, container, { item: kind.id, count: amount, weight });
  const stacks = [...to.stacks];
  const keys = new Map<string, string>();
  for (const { key: old, item, count: many, in: outer } of moved) {
    const fresh = freeKey(stacks, item);
    keys.set(old, fresh);
    // The containers come first: only the one given is not in another.
    const inside = (outer !== null && keys.get(outer)) || container;
    stacks.push({ key: fresh, item, count: many, in: inside });
  }
  return {
    from: {
      ...left,
      stacks: left.stacks.filter((other) => !keys.has(other.key)),
    },
    to: { ...to, stacks },
  };
}

/**
 * Opens a pack: what it is made of takes its place, inside its own container
 * as far as it fits.
 */
export function unpack(
  inventory: Inventory,
  items: Items,
  key: string,
): Inventory {
  const { item, in: place } = findStack(inventory, key);
  const { contents } = findItem(items, item);
  if (!contents) throw new Error(`"${item}" is not a pack`);

  const kinds = Object.entries(contents);
  const isBag = ([id]: [string, number]) => {
    const kind = findItem(items, id);
    return isContainer(kind) && !kind.holds?.only;
  };
  let open = takeOut(inventory, key, 1);
  let bag: string | null = null;
  const main = kinds.find(isBag);
  if (main) {
    const { stacks } = open;
    open = addItem(open, items, main[0], main[1], place);
    bag = open.stacks[stacks.length].key;
  }
  for (const [id, count] of kinds) {
    if (id === main?.[0]) continue;
    const inside = Math.min(count, bag ? roomFor(open, items, id, bag) : 0);
    if (inside > 0) open = addItem(open, items, id, inside, bag);
    if (inside < count) open = addItem(open, items, id, count - inside, place);
  }
  return open;
}

/** What an inventory starts with. */
export interface InventoryInput {
  /** How many of each item, the packs being opened. */
  items?: Readonly<Record<string, number>>;
  /** In copper pieces. */
  money?: number;
  /** Coins on top of `money`. */
  purse?: Partial<Purse>;
}

/** An inventory, as that which the `Sheet` of a new character gives. */
export function createInventory(
  { items: owned = {}, money = 0, purse }: InventoryInput = {},
  items: Items = {},
): Inventory {
  let inventory: Inventory = {
    purse: addCoins(toCoins(money), purse ?? {}),
    stacks: [],
  };
  for (const [id, count] of Object.entries(owned)) {
    inventory = addItem(inventory, items, id, count);
    if (!findItem(items, id).contents) continue;
    for (let index = 0; index < count; index += 1) {
      inventory = unpack(inventory, items, id);
    }
  }
  return inventory;
}

/** Buys some of an item, a bundle by default; throws without the money. */
export function buy(
  inventory: Inventory,
  items: Items,
  item: string,
  count?: number,
  container: string | null = null,
): Inventory {
  const kind = findItem(items, item);
  const purse = pay(inventory.purse, priceOf(kind, count));
  const amount = count ?? kind.bundle ?? 1;
  return addItem({ ...inventory, purse }, items, item, amount, container);
}

/** Sells some of a stack, for half their price unless they are valuable. */
export function sell(
  inventory: Inventory,
  items: Items,
  key: string,
  count = 1,
): Inventory {
  const kind = findItem(items, findStack(inventory, key).item);
  const { purse, stacks } = removeItem(inventory, key, count);
  return { purse: addCoins(purse, toCoins(saleValue(kind, count))), stacks };
}

/** What there is to shoot, by id of item, for a combatant. */
export function ammunitionOf(
  { stacks }: Pick<Inventory, 'stacks'>,
  items: Items,
): Record<string, number> {
  const all: Record<string, number> = {};
  for (const { item, count } of stacks) {
    if (findItem(items, item).category === 'ammunition') {
      all[item] = (all[item] ?? 0) + count;
    }
  }
  return all;
}

/**
 * Takes out the ammunition shot in a fight, from what is `left` after it. With
 * `recover`, which takes a minute, half of it is found again.
 */
export function settleAmmunition(
  inventory: Inventory,
  items: Items,
  left: Readonly<Record<string, number>>,
  { recover = false }: { recover?: boolean } = {},
): Inventory {
  let settled = inventory;
  for (const [id, before] of Object.entries(ammunitionOf(inventory, items))) {
    const shot = before - (Object.hasOwn(left, id) ? left[id] : before);
    checkAmount(`${id} shot`, shot);
    let lost = shot - (recover ? Math.floor(shot / 2) : 0);
    for (const { key, item, count } of inventory.stacks) {
      const taken = item === id ? Math.min(lost, count) : 0;
      if (taken > 0) settled = removeItem(settled, key, taken);
      lost -= taken;
    }
  }
  return settled;
}

/** An empty inventory, as the ground is. */
export function emptyInventory(): Inventory {
  return { purse: createPurse(), stacks: [] };
}
