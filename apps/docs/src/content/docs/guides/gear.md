---
title: Gear, poisons and health
description: What the adventuring gear, the poisons, the hazards and the contagions do, in a fight and out of it.
sidebar:
  order: 11
---

Potions, flasks, nets, ropes and poisons act through functions that you call like the [actions of a fight](/fdw-dnd5/guides/combat/#the-actions): a refusal changes nothing.

```ts
import { poisonTraits } from '@fdw-dnd5/combat';
import { CONTAGIONS } from '@fdw-dnd5/srd/contagions';
import { GEAR, throwFlask } from '@fdw-dnd5/srd/gear';
import { POISONS } from '@fdw-dnd5/srd/poisons';

const combat = new Combat(roller, {
  traits: { ...TRAITS, ...GEAR, ...CONTAGIONS, ...poisonTraits(POISONS) },
});
```

`traits` holds what acts later by itself: the oil that catches fire, the venom on a blade, the fever that comes back. Without it, these effects are there but do nothing.

A fight does not know the [inventory](/fdw-dnd5/guides/inventory/). Once the action succeeds, take the object out with `removeItem`.

## The gear

From `@fdw-dnd5/srd/gear`. Each function takes `(combat, ctx, id, …)`.

| Function                       | What it does                                                                                                |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `drinkPotion(…, { to })`       | A Potion of Healing, for itself or a creature next to it, as a bonus action                                 |
| `drinkAntitoxin(…)`            | For an hour, advantage to avoid or end the poisoned condition, as a bonus action                            |
| `useHealersKit(…, target)`     | Stabilizes without a check. Its uses are a resource: `{ [HEALERS_KIT]: healersKits(1) }`                    |
| `throwFlask(…, target, flask)` | `acid`, `alchemists-fire`, `holy-water` or `oil`, in place of an attack, up to 20 feet                      |
| `throwNet(…, target)`          | Restrains, in place of an attack, up to 15 feet                                                             |
| `bind(…, target, 'rope')`      | A `rope`, a `chain` or `manacles`, on who is grappled, incapacitated or restrained                          |
| `escapeBond(…, { of, burst })` | Gets out of any of these, of a net or of a trap; `burst` breaks it. `of` frees someone from a net or a trap |
| `springTrap(…)`                | The hunting trap that a creature has just stepped on                                                        |
| `crossSpill(…, 'caltrops')`    | `caltrops`, `ball-bearings` or `burning-oil`, for who enters the area. Counts once per turn                 |

What is spread or set on the ground takes `combat.utilize`. Your game knows where it is, and calls `crossSpill` or `springTrap` when someone comes.

`distance` comes from the [map](/fdw-dnd5/guides/space/) when there is one. Without a map, give it; two creatures count as next to each other otherwise. A throw also takes the `cover` of the target, and `unseen` when the thrower does not see it.

A key, a blade or a patient friend ends a bond without a check: `combat.change(ctx, 'bo', (value) => endEffect(value, 'rope'))`.

Holy water only hurts the fiends and the undead: say so with the `type` of the creature. It is humanoid by default.

### The lights

`LIGHTS` gives how far each one lights, and how long it burns. They fit the [lights of a map](/fdw-dnd5/guides/space/); a bullseye lantern needs a `direction`:

```ts
const { bright, dim } = LIGHTS['bullseye-lantern'];
const lantern = { at: 'mira', bright, dim, direction: { x: 1, y: 0 } };
```

`TORCH` is the torch as a weapon, to put in the `weapons` of who holds one.

## On a map

`@fdw-dnd5/srd/spills` leaves on the [map](/fdw-dnd5/guides/space/#areas-that-last) what covers the ground, and calls `crossSpill` by itself.

```ts
import { SPILLS, lightOil, spill } from '@fdw-dnd5/srd/spills';

for (const area of SPILLS) space.areas.register(area);

// The Utilize action; the point is the middle of the square.
const run = await spill(space, ctx, 'mira', 'oil', { x: 3.5, y: 2.5 });
if (run.status === 'success') lightOil(space, ctx, run.value);
```

`caltrops` and `oil` cover 5 feet, within 5 feet; `ball-bearings` 10 feet, within 10 feet. The oil does nothing before `lightOil`, then burns until the end of the turn, two rounds later. What lights it is up to your game. `space.areas.end(ctx, key)` picks the rest up.

## The poisons

`POISONS` has the 14 poisons of the SRD and the basic one. The rules are in `@fdw-dnd5/combat`, so that your game may add its own.

| Function                                 | What it does                                                                      |
| ---------------------------------------- | --------------------------------------------------------------------------------- |
| `expose(combat, ctx, id, poison)`        | The saving throw, the damage, and what lasts. `by` is who gave it                 |
| `coat(combat, ctx, id, weapon, poison)`  | Puts an `injury` poison on a weapon, or on its next ammunition, as a bonus action |
| `shakeAwake(combat, ctx, id, target)`    | Wakes up who some poisons put to sleep, as an action                              |
| `harvestPoison(combat, ctx, id, poison)` | The check to take a dose from a venomous creature                                 |
| `curePoison(combatant)`                  | For `combat.change`: ends the poisoned condition, and all that came with it       |

The first wound delivers what is on a blade. An arrow is used up, hit or miss.

```ts
const nightshade: Poison = {
  id: 'nightshade',
  kind: 'ingested',
  difficulty: 14,
  damage: '2d6',
  half: true, // a success still takes half
  poisoned: {
    lasts: { amount: 1, unit: 'hour' },
    conditions: ['blinded'],
  },
};
const traits = poisonTraits({ ...POISONS, nightshade });
```

Give all the poisons to `poisonTraits` at once.

## The hazards

From `@fdw-dnd5/combat`, and always active.

| Function                                      | What it does                                                                                     |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `ignite(combat, ctx, id)`                     | Burning: 1d4 fire damage at the start of each turn                                               |
| `extinguish(combat, ctx, id)`                 | Rolls on the ground, prone, as an action                                                         |
| `stopBreathing(combat, ctx, id, { choking })` | Holds its breath, then gains a level of exhaustion at the end of each turn; at once if `choking` |
| `breatheAgain(combat, ctx, id)`               | Gives the air back, and removes these levels                                                     |
| `endDay(combat, ctx, id, { food, water })`    | Counts the pounds eaten and the gallons drunk in the day; `dailyNeed(creature)` is the need      |

Thirst and hunger give exhaustion that `exhaust(combatant, -1)` cannot remove before a day with all the water, or all the food.

## Out of a fight

`combat.outside` runs the same functions between two fights. Nobody has a turn, so nothing is paid.

```ts
const run = await combat.outside(party, async (ctx) => {
  await drinkPotion(combat, ctx, 'mira');
  await combat.happen(ctx, 'mira', 'dawn');
});
if (run.status === 'success') party = run.value.combatants;
```

`combat.happen(ctx, id, event)` tells a creature of an event. Its effects act, some end, and its resources come back. The poisons and the contagions listen to three of them:

| Event       | When your game calls it                        | Who listens                               |
| ----------- | ---------------------------------------------- | ----------------------------------------- |
| `dawn`      | Each day                                       | Pale tincture, cackle fever, sewer plague |
| `midnight`  | Each night                                     | Midnight tears                            |
| `long-rest` | [`longRest`](/fdw-dnd5/guides/rests/) tells it | Cackle fever                              |

Time itself goes by with [`passTime`](/fdw-dnd5/guides/rests/), or by itself during a rest. A fire or a lack of air counts in turns: play them with `begin`, even without an enemy.

## The contagions

From `@fdw-dnd5/srd/contagions`: `cackle-fever`, `sewer-plague` and `sight-rot`.

| Function                                            | What it does                                                                     |
| --------------------------------------------------- | -------------------------------------------------------------------------------- |
| `contract(combat, ctx, id, contagion, { carrier })` | The saving throw of who is exposed; `null` when nothing can happen               |
| `infect(combat, ctx, id, contagion)`                | Without a saving throw, as a tainted potion does                                 |
| `recuperate(combat, ctx, id)`                       | After 3 days of rest: a success gives advantage against the contagions for a day |
| `applyOintment(combat, ctx, id)`                    | Suppresses sight rot for a day, and cures it after the third one                 |
| `cureContagion(combatant, contagion)`               | For `combat.change`: the end, by magic                                           |

The sewer plague also spoils the [rests](/fdw-dnd5/guides/rests/#what-changes-a-rest).

## Not there yet

- Attacks on objects, as a net to cut: see `escapeBond`, or end the effect yourself.
