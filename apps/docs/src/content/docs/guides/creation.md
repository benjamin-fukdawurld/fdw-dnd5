---
title: Create and advance a character
description: From the ability scores to level 20, choice by choice, with @fdw-dnd5/character.
sidebar:
  order: 4.5
---

`createCharacter` takes a sheet that is already filled in. To let a player fill it in, `@fdw-dnd5/character` works the other way round: you keep the **decisions** in a `Build`, and `resolveBuild` works out the sheet, what is left to choose, and what is wrong.

```ts
import { createBuild, pick, resolveBuild } from '@fdw-dnd5/character';
import { CATALOG } from '@fdw-dnd5/srd/catalog';

let borin = createBuild({
  id: 'borin',
  species: 'dwarf',
  background: 'soldier',
  levels: [{ class: 'fighter' }],
});
borin = pick(borin, 'class/fighter/1/skills', 'survival', 'perception');

const { sheet, missing, choices, issues, complete } = resolveBuild(
  borin,
  CATALOG,
);
```

A build is plain data: save it, and work out the sheet again when you load it. The steps can be taken in any order.

## What to show

| Field      | What it holds                                                                     |
| ---------- | --------------------------------------------------------------------------------- |
| `missing`  | The steps not taken: `abilities`, `species`, `background`, `class`                |
| `choices`  | Every choice, made or not: its `path`, its `options`, what is `picked` and `left` |
| `issues`   | What to correct: the `path`, a `code` to translate, and the `value` refused       |
| `unused`   | The picks that nothing asks for any more                                          |
| `sheet`    | The character so far; `null` without a class or all the scores                    |
| `complete` | Nothing is missing, left or wrong                                                 |

A pick may open other choices: a feat that raises an ability asks which one. They come right away in the next resolution, under the path of the pick, as `class/fighter/4/feat/grappler/ability`.

A refused pick does not count, but the others of the same choice do. If the player changes species, the picks of the first one wait in `unused`: they are back if the species is.

The alignment is optional, so it is never `missing`.

## The ability scores

`abilities` holds the scores **before** the background raises them, and how they were found:

| `method`         | What is checked                                                 |
| ---------------- | --------------------------------------------------------------- |
| `standard-array` | 15, 14, 13, 12, 10 and 8, each one once                         |
| `point-cost`     | From 8 to 15, for 27 points; `pointCost(scores)` gives the cost |
| `rolled`         | The six numbers of `rolls`, that `rollScores(roller)` gives     |
| `free`           | From 1 to 30, for a game with its own way                       |

To raise an ability by 2, pick it twice: `pick(borin, 'background/soldier/abilities', 'strength', 'strength', 'constitution')`.

## Gain a level

Add a level to the build, in the same class or in another one:

```ts
borin = { ...borin, levels: [...borin.levels, { class: 'fighter', roll: 9 }] };
```

- `roll` is what the hit die gave. Without it, the level takes the fixed value.
- Another class needs 13 in its primary abilities and in those of the classes already taken. `canMulticlass(sheet.abilities, CATALOG.classes.wizard)` tells it beforehand. It gives fewer proficiencies than a first class.
- With `experience`, the points must be enough for the level. Leave it `null` if the game master says when to gain a level. `levelFor(points)` and `experienceFor(level)` read the table.
- A feat is judged on what the character was at that level: a score reached at level 8 does not open a feat at level 4.
- `bonusFeats` adds the feats that the game master gives. Past level 20, `bonusFeatsFor(points)` says how many.

`levelUp`, in the [guide to characters](/fdw-dnd5/guides/character/), is for a sheet written by hand. It gives no choice: with a build, add the level there.

## The spells

The lineages of the elf, the gnome and the tiefling give spells, some of them at levels 3 and 5. Magic Initiate asks for a list, then for an ability, two cantrips and a spell of level 1. The sage has the list of the wizard already:

```ts
const at = 'background/sage/magic-initiate/spell-list/wizard';
mira = pick(mira, `${at}/spellcasting-ability`, 'intelligence');
mira = pick(mira, `${at}/cantrips`, 'fire-bolt');
mira = pick(mira, `${at}/spell`, 'shield');
```

The options of a choice of kind `spell` come from the `spells` of the catalog; when there are fewer than it asks for, it asks for fewer. A spell already known from the same source is refused, with `already-known`.

They go to the `spellcasting` of the sheet, once their ability is chosen. `spellUses` says how many times each one is cast without a slot between two long rests; `combatantOf` makes resources of it, for a [casting](/fdw-dnd5/guides/magic/#casting) with `free: true`. The spells of the classes are not chosen here yet: add them to `spellcasting`.

## The sheet

A `Sheet` is a `Character`, for all the [tests](/fdw-dnd5/guides/character/#the-tests), with its species, its languages, its tools, its speed, its resistances, its training, its `feats` and its `features`.

`combatantOf` makes it ready for a [fight](/fdw-dnd5/guides/combat/):

```ts
const combatant = combatantOf(sheet, {
  gear: { armor: ARMORS['chain-mail'], weapons: [WEAPONS.longsword] },
  wielded: ['longsword'],
});
```

`raised` holds the abilities that each feat has raised.

`items` and `money` are what the character starts with, from the choices named `equipment` of its background and of its first class. `createInventory(sheet, ITEMS)` makes an [inventory](/fdw-dnd5/guides/inventory/) of them. From level 5, `startingMoney(level, roll)` gives the money that the game master may add, from a d10.

For the traits and the feats to act in a fight, give `traits: TRAITS` too: see [Traits and feats](/fdw-dnd5/guides/traits/).

## Add your own

A catalog is a plain object. Add a species, a background, a class or a feat to that of the SRD:

```ts
const catalog: Catalog = {
  ...CATALOG,
  species: {
    ...CATALOG.species,
    catfolk: {
      id: 'catfolk',
      size: 'medium',
      speed: 35,
      senses: { darkvision: 60 },
      features: ['nine-lives'],
      choices: [
        { id: 'instinct', kind: 'skill', from: ['stealth', 'acrobatics'] },
      ],
      levels: { 5: { features: ['pounce'] } },
    },
  },
};
```

Everything gives the same `Grants`: proficiencies, senses, a speed, features, feats, and choices. A choice of kind `option` gives grants of its own, which may hold other choices. With `levels`, an option or a feat gives more at a later level of the character.

To give spells, fill in `spells`:

```ts
const gift: Grants = {
  spells: {
    id: 'catfolk',
    ability: 'charisma',
    cantrips: ['sacred-flame'],
    prepared: { invisibility: 1 }, // one use without a slot
  },
};
```
