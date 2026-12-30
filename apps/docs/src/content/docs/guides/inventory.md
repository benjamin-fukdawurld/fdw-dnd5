---
title: Inventory
description: What a creature owns, its weight and its price, with @fdw-dnd5/equipment.
sidebar:
  order: 5.5
---

`@fdw-dnd5/equipment` also keeps what a creature owns: its coins, its bags, and what they contain. An `Inventory` is a plain object, apart from the [gear](/fdw-dnd5/guides/equipment/) worn and held in a fight. Each function returns a new inventory, and throws on what is impossible.

```ts
import { addItem, buy, createInventory } from '@fdw-dnd5/equipment';
import { ITEMS } from '@fdw-dnd5/srd/items';

let bag = createInventory(sheet, ITEMS); // what a new character starts with
bag = buy(bag, ITEMS, 'rope');
bag = addItem(bag, ITEMS, 'torch', 5, 'backpack');
```

The inventory only holds ids. What they mean is in the items given with it: `ITEMS`, those of the [SRD](/fdw-dnd5/guides/srd/), or your own.

## Items

```ts
const items: Items = {
  ...ITEMS,
  ruby: {
    id: 'ruby',
    category: 'gear',
    cost: 5000,
    weight: 0,
    valuable: true,
  },
};
```

`cost` is in copper pieces, as every amount, and `weight` in pounds. Both are for a whole `bundle`: 20 arrows cost 1 GP and weigh 1 pound.

## Bags

The same items at the same place make one stack. A container is always alone, under a key of its own: `backpack`, then `backpack-2`.

| Function                               | Role                                                       |
| -------------------------------------- | ---------------------------------------------------------- |
| `addItem`, `removeItem`                | Finds an item, uses it up                                  |
| `moveItem(bag, items, key, container)` | Puts a stack in a container, or out of any with `null`     |
| `transfer(from, to, items, key)`       | Gives a stack to a friend, a mount or the ground           |
| `unpack(bag, items, key)`              | Opens a pack: its contents go in its backpack while it can |
| `roomFor(bag, items, item, container)` | How many more fit                                          |
| `stacksIn`, `findStack`, `countOf`     | Reads the inventory                                        |
| `stackWeight`, `inventoryWeight`       | The weight, in pounds, contents and coins included         |

A bag moves with its contents. A backpack stops at 30 pounds, a quiver only takes 20 arrows. No item has a volume: whether a ladder fits in a chest is up to your game, which can read `holds.cubicFeet` and `holds.pints`.

## Money

A `Purse` counts the coins: `cp`, `sp`, `ep`, `gp` and `pp`.

- `pay(purse, amount)` gives the small coins first, and takes the change.
- `buy` only sells whole bundles. `sell` gives half the price, or all of it for a `valuable`.
- `toCoins(1234)` makes 12 GP, 3 SP and 4 CP. `purseValue(purse)` does the reverse.

## Weight

```ts
const load = inventoryLoad(creature, bag, ITEMS); // 'free', 'overloaded' or 'stuck'
```

`carryingCapacity(creature)` depends on its strength and its size; a goliath counts as one size larger. Above it, the speed is 5 feet at most; above twice that, nothing moves. In a [combat](/fdw-dnd5/guides/combat/), set `overloaded: true` on the creature.

`teamCapacity(540, 540)` is what two draft horses pull, the vehicle included.

## Armor

`changeMinutes(from, to)` tells how long it takes to go from an armor to another, or to none with `null`. A shield takes an action: `combat.changeShield`.

An armor may ask for a `strength`. Without it, its wearer loses 10 feet of speed, which `combat` takes into account.

## Craft

```ts
const { tools, materials, hours } = craftingOf(ITEMS['plate-armor'], 2);
const made = craft(bag, ITEMS, 'plate-armor', [bryn, joss]);
```

Everyone must be proficient with one of the tools, which must be in the inventory that pays. The materials cost half the price, and each 10 GP takes a day of 8 hours, shared between those who work. `craft` pays and adds the item; the time is up to your game.

## Ammunition

```ts
const archer = combatantOf(sheet, {
  gear,
  ammunition: ammunitionOf(bag, ITEMS),
});

// After the fight; `recover` takes a minute, and finds half of it.
bag = settleAmmunition(bag, ITEMS, archer.ammunition, { recover: true });
```

Take `ammunition` from the state at the end of the fight.

What the potions, the flasks and the ropes do is in the [guide to the gear](/fdw-dnd5/guides/gear/).
