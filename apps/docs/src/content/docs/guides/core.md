---
title: Abilities and d20 tests
description: Ability modifiers, the proficiency bonus and the d20 test of @fdw-dnd5/core.
sidebar:
  order: 3
---

`@fdw-dnd5/core` holds what every domain of the rules shares: the six abilities, the proficiency bonus, and the d20 test behind every check, saving throw and attack.

It builds on the [pipelines](https://github.com/benjamin-fukdawurld/fdw-kit/blob/main/apps/docs/src/content/docs/guides/pipeline.md) of `fdw-kit` and the [dice](https://github.com/benjamin-fukdawurld/fdw-tgk/blob/main/apps/docs/src/content/docs/guides/dice.md) of `fdw-tgk`.

## Abilities and proficiency

```ts
abilityModifier(16); // 3
proficiencyBonus(5); // 3
```

Scores and levels go from 1 to 30; anything else throws. `proficiencyBonus` takes a challenge rating too; below 1, use 1.

## A d20 test

```ts
import { createD20Test, d20Pipeline } from '@fdw-dnd5/core';
import { randomRoller } from '@fdw-tgk/dice';

const pipeline = d20Pipeline(randomRoller());

const { value } = await pipeline.run(
  createD20Test({
    kind: 'save',
    creature: 'knight',
    ability: 'dexterity',
    difficulty: 15,
    bonuses: [{ label: 'dexterity', value: 1 }],
  }),
);
value.result; // { success, critical, natural, total }
```

- `kind` is `check`, `save` or `attack`. The rules differ only for an attack: a natural 1 misses, a natural 20 hits and is critical.
- `difficulty` is the DC, or the armor class. Left out, there is nothing to beat: `success` is `null` and only `total` matters, as for initiative.
- `ability` names the ability, it does not add its modifier: give every bonus yourself.

## Place an effect

An effect is a middleware. The test has two steps, `d20Order.roll` and `d20Order.resolve`:

| Where                      | What for                                | Examples                     |
| -------------------------- | --------------------------------------- | ---------------------------- |
| `before(d20Order.roll)`    | Give advantage, a bonus, a penalty      | Bless, a poisoned creature   |
| `before(d20Order.resolve)` | React to the d20, not yet to its result | Shield, Legendary Resistance |
| `after(d20Order.resolve)`  | React to the result                     | A counterattack              |

```ts
pipeline.use({
  label: 'Poisoned',
  source: 'poison',
  order: before(d20Order.roll),
  middleware: async (ctx) => {
    if (ctx.value.kind !== 'save') {
      ctx.update((test) => {
        test.disadvantage.push('poisoned');
      });
    }
    await ctx.next();
  },
});
```

Before the result is set, `resolveD20(ctx.value)` tells what it would be.

## What an effect may change

- **`advantage`, `disadvantage`**: lists of sources. One of each cancels out, whatever the numbers. Set them before the roll: later, no second d20 is thrown.
- **`bonuses`**: whole numbers, with a label. Roll a bonus die in the effect and add what it gives.
- **`difficulty`**: Shield adds 5 to it.
- **`rolls`**: replace a d20 to reroll it.
- **`automatic`**: `'success'` or `'failure'` decides the test. Set before the roll, no d20 is thrown.
- **`criticalFrom`**: 19 for a wider critical range. A 19 still has to hit.

An effect that prevents the test refuses it with `ctx.refuse`. If it only skips `next()`, `result` stays `null`.

## Add your own fields

Effects often need more than the test, such as the target or its distance. Extend it:

```ts
interface Attack extends D20Test {
  target: string;
  distance: number;
}

const pipeline = d20Pipeline<Attack>(roller);
```

A second type parameter lists the refusals, as for any pipeline.
