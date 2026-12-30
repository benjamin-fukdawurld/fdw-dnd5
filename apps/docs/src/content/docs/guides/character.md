---
title: Characters
description: The sheet of a creature, its levels and its checks, with @fdw-dnd5/character.
sidebar:
  order: 4
---

`@fdw-dnd5/character` holds the sheet of a creature and fills in its d20 tests. The [pipeline of `core`](/fdw-dnd5/guides/core/) rolls them.

## A creature or a character

A `Creature` has abilities, a proficiency bonus, saving throws and skills. That is enough for a monster: write it as a plain object, from its stat block.

A `Character` is a creature with classes. To build one with a player, from its species to its feats, see [Create and advance a character](/fdw-dnd5/guides/creation/). `createCharacter` checks it and works out its proficiency bonus:

```ts
const mira = createCharacter({
  id: 'mira',
  abilities: {
    strength: 10,
    dexterity: 16,
    constitution: 14,
    intelligence: 12,
    wisdom: 13,
    charisma: 8,
  },
  classes: [{ name: 'rogue', hitDie: 8, level: 4 }],
  saves: ['dexterity', 'intelligence'],
  skills: { stealth: 'expert', perception: 'proficient' },
});
```

With several classes, put the one of level 1 first: it gives its whole hit die.

- `levelUp(mira, { name: 'rogue', hitDie: 8 })` returns the character one level higher. A new name opens a new class. `roll` gives what the hit die rolled.
- `characterLevel(mira)` adds up the levels.
- `maxHitPoints(mira)` uses the rolls of the hit dice, or their fixed value, and adds `hitPointsPerLevel`, as for a dwarf.

## Size and senses

`size` goes from `'tiny'` to `'gargantuan'`; without it, a creature is medium. `sizeGap(creature, other)` counts how many sizes larger the first one is. `senses` holds how far each one goes, in feet: `{ darkvision: 60, blindsight: 10 }`. `type` is its kind (`'undead'`, `'fiend'`…); without it, it is a humanoid.

`jumpDistance(creature, 'long', { running: true })` gives how far it jumps, or how high with `'high'`.

They act in a [fight](/fdw-dnd5/guides/combat/#move).

## The tests

| Function                             | Bonuses                                                     |
| ------------------------------------ | ----------------------------------------------------------- |
| `abilityCheck(creature, 'strength')` | The ability                                                 |
| `skillCheck(creature, 'stealth')`    | The ability, and the proficiency once or twice              |
| `savingThrow(creature, 'dexterity')` | The ability, and the proficiency if it has it               |
| `toolCheck(creature, tool)`          | The ability, and the proficiency with the tool or the skill |

Each returns a `SheetTest`, to run in a `d20Pipeline<SheetTest>`. A last argument brings the situation:

```ts
skillCheck(mira, 'stealth', {
  difficulty: 15,
  advantage: ['darkness'],
  bonuses: [{ label: 'guidance', value: 3 }],
});
```

`skillCheck` also takes an `ability`, to replace the usual one: strength to intimidate.

`toolCheck` takes a tool of `@fdw-dnd5/srd/tools`, and a `skill` if one goes with it. Knowing both gives advantage: the proficiency still counts once.

`passiveScore(mira, 'perception')` needs no roll. Its third argument, `'advantage'` or `'disadvantage'`, is worth 5.

## An effect on one skill

The test holds its `skill`, which is `null` for the others:

```ts
pipeline.use({
  source: 'elven cloak',
  order: before(d20Order.roll),
  middleware: async (ctx) => {
    if (ctx.value.creature === 'mira' && ctx.value.skill === 'stealth') {
      ctx.update((test) => {
        test.advantage.push('elven cloak');
      });
    }
    await ctx.next();
  },
});
```
