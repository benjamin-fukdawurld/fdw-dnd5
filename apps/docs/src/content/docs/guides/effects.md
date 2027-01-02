---
title: Effects
description: What lasts on a creature, what it uses up and what it decides, with @fdw-dnd5/effects.
sidebar:
  order: 6
---

`@fdw-dnd5/effects` holds what lasts on a creature: a spell, a condition, a feature. An effect is plain data, so it is saved with the game, and undone with a refused action. [`@fdw-dnd5/combat`](/fdw-dnd5/guides/combat/) makes it act in a fight.

## An effect

```ts
const holdPerson = createEffect({
  id: 'hold-person',
  source: 'mira',
  until: lasting({ amount: 1, unit: 'minute' }),
  conditions: ['paralyzed'],
  save: { ability: 'wisdom', difficulty: 13, phase: 'end' },
});
```

Only `id` is required.

| Field        | Role                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------- |
| `source`     | The id of a creature, or a name                                                                               |
| `until`      | When it ends; `null` until it is removed                                                                      |
| `endsOn`     | The events that end it early                                                                                  |
| `save`       | A saving throw made again each turn, which ends it                                                            |
| `conditions` | What the bearer has as long as it lasts                                                                       |
| `modifiers`  | What it changes on the bearer, see below                                                                      |
| `potency`    | Of two effects of one name, the higher one counts                                                             |
| `heldBy`     | Who [concentrates](/fdw-dnd5/guides/magic/#concentration) on it; it ends with the concentration               |
| `level`      | Of the spell that put it, 0 for a cantrip: what [Dispel Magic](/fdw-dnd5/guides/magic/#dispel-magic) looks at |
| `leaves`     | The effect that comes over the bearer when it ends, until the end of its next turn                            |
| `data`       | For its definition: the die of a feature, a chosen type…; `used` goes back to `false` at each turn            |

Many effects need nothing more. One that changes rolls also has a [definition](/fdw-dnd5/guides/combat/#effects), registered once by its `id`. An effect whose name has no definition does only what its data says: check the spelling.

## What it changes on the bearer

| `modifiers`                                     | What changes                                                                                              |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `armorClass`, `speed`                           | Added to the armor class and to the speed                                                                 |
| `armored`                                       | Added to the armor class, in armor only                                                                   |
| `size`                                          | The size                                                                                                  |
| `senses`, `speeds`                              | The senses and the other speeds; the highest counts. `{ fly: 'walk' }`: as fast as on foot                |
| `pierces`                                       | The types of damage whose resistance it ignores                                                           |
| `dragsFreely`                                   | Drags for free who is no larger than itself                                                               |
| `nimble`, `hidesBehind`                         | On a [map](/fdw-dnd5/guides/space/): goes through the space of a larger creature, hides behind one        |
| `halvesSpeed`, `stops`                          | Half of the speed once the rest is counted, or none                                                       |
| `exhaustion`                                    | The levels of exhaustion that nothing removes as long as it lasts                                         |
| `wounds`                                        | The lost hit points that no healing gives back as long as it lasts                                        |
| `sleepless`, `restless`                         | Shorter [rests](/fdw-dnd5/guides/rests/#what-changes-a-rest), or spoiled ones                             |
| `suppresses`                                    | The names of the effects that do nothing as long as it lasts                                              |
| `quells`                                        | No magic works on its bearer: the effects with a `level` do nothing as long as it lasts                   |
| `outlives`                                      | It ends in place of a death that takes no hit points                                                      |
| `mute`                                          | It cannot speak, nor cast a spell that has words                                                          |
| `armorBase`, `armorMinimum`                     | An armor class without armor, before the dexterity, and the lowest it can be                              |
| `grows`                                         | How many sizes larger, or smaller below 0                                                                 |
| `onlySpeeds`, `hovers`, `doublesSpeed`          | The only ways it moves; it never falls; twice as fast                                                     |
| `leaps`, `floats`                               | Once a turn, a long jump for a few feet; the next fall does not hurt                                      |
| `maximum`, `unhealing`                          | Added to the maximum of hit points; nothing heals it                                                      |
| `resists`, `resistsAll`, `immune`, `vulnerable` | The types of damage it resists, all of them, those that do nothing, or those that hurt twice as much      |
| `wards`, `wardsFrom`, `voids`                   | The conditions it cannot get, from anyone or from some creatures; those that do nothing meanwhile         |
| `denies`                                        | What it cannot do: `action`, `bonusAction`, `reaction`, `opportunity`, `attack`, `shoot`, `cast`, `magic` |
| `oneAction`, `oneAttack`                        | An action or a bonus action, not both; a single attack                                                    |
| `pinned`                                        | It does not stand up                                                                                      |
| `fumbles`                                       | The chances out of 100 that a spell with gestures fails                                                   |
| `seesInvisible`, `sheds`                        | It sees the invisible; it gives light around it                                                           |
| `unhindered`                                    | No difficult terrain slows it down, and magic neither slows, paralyzes nor restrains it                   |
| `away`                                          | On another plane, out of reach; `'alone'`, even from those who are away too                               |
| `recallsSlots`                                  | The highest slot that a casting may spare                                                                 |

## Two effects of one name

They do not add up. `applyingEffects(effects)` gives those that count: the strongest of each name, or the latest of equals. The others stay, and take over when it ends. The same effect from the same source is replaced.

A definition with `bySource: true` lets each source have its own, as for a mark that helps only who put it.

## How long

`lasting` counts in seconds. A fight counts in turns: `begin` and `Combat.apply` convert, and `afterFight` converts back. A round is 6 seconds; what is counted in turns this way ends at the start of a turn.

`until` also takes a point of the fight, such as “until the end of its next turn”: `{ id: 'orc', round: 3, phase: 'end' }`.

Outside of a fight, `elapseEffects(effects, seconds)` lets time go by, and `endEffectsOn(effects, 'long-rest')` ends what an event ends; [`Combat.happen`](/fdw-dnd5/guides/gear/#out-of-a-fight) also makes the effects act then. A long rest counts as a short one too. A fight tells the bearers `attacks`, `acts` (any other action), `incapacitated`, `deals-damage`, `takes-damage` and `targeted` (an attack roll against it) by itself; `affects` comes when it does something to someone else; a casting adds `casts`, `cast` once it is over, and `speaks` if the spell has words.

## Resources

What a creature can use up, by name:

```ts
const resources = {
  'second-wind': createResource({
    max: 2,
    recovers: [
      { on: 'short-rest', amount: 1 },
      { on: 'long-rest', amount: 'all' },
    ],
  }),
  // Recharge 5–6
  'fire-breath': createResource({
    max: 1,
    recovers: [{ on: 'turn-start', amount: 'all', recharge: 5 }],
  }),
};
```

`spendResource` throws when there is not enough; `resourceLeft` tells. `recoverResources(resources, event, roller)` gives back what an event does; `amount` may be dice, such as `1d6+4`.

A fight gives back by itself what comes back on `initiative`, on `turn-start` (the start of its turn) and on `each-turn` (the start of any turn, for what is used once per turn).

`inspire(resources)` gives Heroic Inspiration, which is a resource too. In a fight, its holder is offered to reroll a die of its tests and of its damage.

## Decisions

The rules sometimes need an answer: use this reaction, reroll which die, choose which target. The game gives a function, which may take its time:

```ts
const decide: Decide = async (kind, question, signal) => {
  // 'reaction' → true, 'reroll' → the index of a die, 'choice' → the options
  return show(kind, question, signal); // null declines
};
const combat = new Combat(roller, { decide });
```

Without it, everything optional is declined. An answer that was not offered throws. For the tests, `scriptedDecisions` gives answers written in advance.
