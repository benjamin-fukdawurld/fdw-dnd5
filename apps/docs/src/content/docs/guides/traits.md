---
title: Traits and feats
description: What the traits of a species and the feats do in a fight, with @fdw-dnd5/srd/traits.
sidebar:
  order: 10
---

The sheet of a character only has the names of its traits (`features`) and of its feats (`feats`). `@fdw-dnd5/srd/traits` makes them act in a [fight](/fdw-dnd5/guides/combat/).

```ts
import { TRAITS, breathe } from '@fdw-dnd5/srd/traits';

const combat = new Combat(roller, { decide, traits: TRAITS });
const rhaz = combatantOf(sheet, { traits: TRAITS, gear, wielded });
```

`combatantOf` puts on the combatant the effects of what it has, and the resources that count its uses. From one fight to the next, keep the combatants that `afterFight` gives. If you make one again from its sheet, give it the `resources` it has left.

## What acts by itself

| Who                  | What happens                                                                                                    |
| -------------------- | --------------------------------------------------------------------------------------------------------------- |
| Dwarf, elf           | Advantage to avoid or end the poisoned condition (dwarf), or the charmed one (elf)                              |
| Gnome                | Advantage on the intelligence, wisdom and charisma saving throws                                                |
| Goliath              | Advantage on a check to escape a grapple                                                                        |
| Halfling             | Advantage against the frightened condition; a 1 on a d20 is rolled again                                        |
| Halfling, on a map   | Goes through the space of a larger creature, and hides behind one                                               |
| Elf                  | A [long rest](/fdw-dnd5/guides/rests/) of 4 hours, awake                                                        |
| Human                | Heroic Inspiration at the end of a long rest                                                                    |
| Alert                | The proficiency bonus to initiative                                                                             |
| Grappler             | Advantage to attack who it grapples, whom it drags for free if no larger than itself                            |
| Archery, Defense     | 2 to attack with a ranged weapon; 1 to the armor class in armor                                                 |
| Great Weapon         | A 1 or a 2 on a damage die counts for 3, with a melee weapon in both hands                                      |
| Two-Weapon           | The ability counts in the damage of the extra attack                                                            |
| Irresistible Offense | Ignores the resistance to bludgeoning, piercing and slashing damage; on a 20, adds the score raised by the boon |
| Night Spirit         | In dim light or darkness, resists everything but psychic and radiant damage                                     |

## What `decide` is asked

The `source` of the question is the name of the trait. Nothing is asked when it has no use left, or would change nothing.

| `source`                 | Question   | When                                                                                            |
| ------------------------ | ---------- | ----------------------------------------------------------------------------------------------- |
| `fires-burn`             | `choice`   | Its attack hurts someone: 1d10 more fire damage                                                 |
| `frosts-chill`           | `choice`   | The same, with 1d6 cold damage and 10 feet of speed less                                        |
| `hills-tumble`           | `choice`   | The same, on a large creature at most: it falls prone                                           |
| `stones-endurance`       | `reaction` | It takes damage: 1d12 and its constitution less                                                 |
| `storms-thunder`         | `reaction` | A creature within 60 feet hurts it: 1d8 thunder damage in return                                |
| `relentless-endurance`   | `choice`   | It falls to 0 hit points: 1 instead                                                             |
| `resourceful`            | `choice`   | A human finishes a long rest with Heroic Inspiration already: another character to give it to   |
| `savage-attacker`        | `choice`   | It hits with a weapon, once per turn: the best of two rolls. Asked before the damage            |
| `grappler`               | `choice`   | It hits with an unarmed strike of its Attack action, once per turn: it grapples too             |
| `boon-of-combat-prowess` | `choice`   | It misses, once until its next turn: it hits instead                                            |
| `boon-of-fate`           | `choice`   | Someone within 60 feet makes a d20 test: `bonus` for a failure, `penalty` for a success, of 2d4 |

A `choice` has a single option: the creature concerned, except for `resourceful` and `boon-of-fate`. `null` declines.

## What the player asks for

These functions are actions, as those of `Combat`: call them in the turn of the creature. A refusal changes nothing.

| Function                            | What it does                                                                                                                         |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `breathe(combat, ctx, id, targets)` | The breath of a dragonborn, in place of an attack                                                                                    |
| `spreadWings(combat, ctx, id)`      | Its wings, from level 5: it flies as fast as it walks                                                                                |
| `senseStone(combat, ctx, id)`       | The tremorsense of a dwarf. Your game checks that it stands on stone                                                                 |
| `growLarge(combat, ctx, id)`        | The large form of a goliath, from level 5; `combat.no-room` on a map without the room                                                |
| `cloudsJaunt(combat, ctx, id)`      | Pays for the teleportation of a goliath                                                                                              |
| `adrenalineRush(combat, ctx, id)`   | The Dash of an orc, with temporary hit points                                                                                        |
| `blinkSteps(combat, ctx, id)`       | Boon of Dimensional Travel: allows a teleportation once the Attack action, whose other attacks are lost, or the Magic action is used |
| `mergeWithShadows(combat, ctx, id)` | Boon of the Night Spirit: invisible until it acts; `combat.lit` in bright light                                                      |

Most take a bonus action. The wings, the tremorsense and the large form last 10 minutes; the player may stop them before:

```ts
combat.change(ctx, 'rhaz', (value) => endEffect(value, 'draconic-flight'));
```

### The breath

The [map](/fdw-dnd5/guides/space/#areas-of-effect) says who is in the area, a cone of 15 feet or a line of 30 feet:

```ts
const cone = { shape: 'cone', length: 15, ...aim(ctx.value, 'rhaz', 'orc') };
const targets = creaturesIn(ctx.value, cone).map(({ id, cover }) => ({
  id,
  situation: coverSituation(cover),
}));
const run = await breathe(combat, ctx, 'rhaz', targets);
```

### The teleportations

`cloudsJaunt` and `blinkSteps` pay, then the map moves the creature. In one `action`, a wrong place gives everything back:

```ts
await combat.action(ctx, 'Jaunt', async (child) => {
  valueOf(child, await cloudsJaunt(combat, child, 'ana'));
  const options = { within: 30, sight: true };
  valueOf(child, await space.teleport(child, 'ana', { x: 6, y: 2 }, options));
});
```

### The Alert feat

It may exchange its initiative with that of a willing ally, before the first turn:

```ts
const { state } = await combat.begin(combatants);
const swapped = swapInitiative(state, 'ana', 'bo');
```

## The shadows

A [map](/fdw-dnd5/guides/space/#cover-and-sight) knows who is in dim light or darkness. Without one, your game says it: `shaded: true` in `combatantOf`, or with `combat.change`.

## Add your own

A trait has the name that the sheet gives it. Each of its three parts is optional:

```ts
const traits: Traits = {
  ...TRAITS,
  'nine-lives': {
    // Always on the creature.
    effect: (sheet) => ({ data: { bonus: sheet.proficiencyBonus } }),
    // Its uses.
    resource: () => ({
      max: 9,
      recovers: [{ on: 'long-rest', amount: 'all' }],
    }),
    // What the effect does, moment by moment.
    definition: { onDamageTaken: { apply: async (ctx, effect, combat) => {} } },
  },
};
```

The moments are those of the [effects](/fdw-dnd5/guides/combat/#effects).

## The spells

The Boon of Spell Recall is read by the [casting](/fdw-dnd5/guides/magic/#casting): with a slot of level 1 to 4, a d4 that gives this level spares the slot. The spells of a lineage and of Magic Initiate are in the [`spellcasting`](/fdw-dnd5/guides/creation/#the-spells) of the sheet.
