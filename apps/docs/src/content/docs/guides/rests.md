---
title: Rests
description: Short and long rests, hit dice, sleep and the hours that go by, with @fdw-dnd5/combat.
sidebar:
  order: 12
---

A rest takes place [out of a fight](/fdw-dnd5/guides/gear/#out-of-a-fight), one creature at a time.

```ts
import { longRest, shortRest } from '@fdw-dnd5/combat';

const run = await combat.outside(party, async (ctx) => {
  await shortRest(combat, ctx, 'mira');
  await longRest(combat, ctx, 'mira');
});
if (run.status === 'success') party = run.value.combatants;
```

| Function                                          | How long                               | What it gives back                                                                             |
| ------------------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `shortRest(combat, ctx, id)`                      | 1 hour                                 | What comes back on `short-rest`, and hit points for the hit dice spent                         |
| `longRest(combat, ctx, id, { interruptedAfter })` | 8 hours, or 4 for the trance of an elf | All the hit points and the hit dice, what comes back on either rest, and a level of exhaustion |

Both give `{ hours, finished, dice }`: the time taken, whether the rest was finished, and the hit dice spent. A long rest also ends the temporary hit points.

They make their own hours go by for the creature: an effect with less time left is over. Do not call `elapseEffects` for these hours. For any other time, `passTime(combat, ctx, id, { amount: 2, unit: 'hour' })` does the same.

A rest is refused with `combat.no-rest`. Its `reason` is `downed` (at 0 hit points), `fight`, or `rested`: a long rest starts 16 hours after the last one at the earliest.

## The hit dice

They are resources, by number of faces: `hit-dice:d10`. `combatantOf` gives those of all the classes. For a monster, or when some are already spent:

```ts
const wolf = createCombatant({
  creature,
  hitPoints: 11,
  resources: hitDice({ 8: 2 }),
});
hitDiceLeft(wolf.resources); // [{ resource: 'hit-dice:d8', faces: 8, left: 2 }]
```

In a short rest, [`decide`](/fdw-dnd5/guides/effects/#decisions) is asked a `choice` from `hit-dice`, among the dice left. It is asked again after each roll, until it answers `null`, or until nothing is left to heal. Each die gives its roll and the constitution modifier, 1 hit point at least. Heroic Inspiration may reroll it.

## An interrupted rest

A fight, a spell other than a cantrip or some damage stops a rest. Your game knows when.

- **A short rest** then gives nothing: only call `passTime`.
- **A long rest** gives what a short one does if it lasted an hour. Say when it stopped, then call it again to resume it:

```ts
await longRest(combat, ctx, 'mira', { interruptedAfter: 3 });
// The fight, then the 5 hours left and 1 more:
await longRest(combat, ctx, 'mira'); // hours: 6
```

It may be resumed within the hour. Later, it starts again from nothing.

## Sleep

`fallAsleep` and `stopSleeping` are for `combat.change`. Who sleeps is unconscious, until some damage or the end of its long rest. An elf stays awake.

```ts
combat.change(ctx, 'mira', fallAsleep);
```

An ambush then starts with `begin`, on creatures that are still asleep. A noise or a friend wakes them up: call `stopSleeping`. They are still prone.

Who keeps watch, and for how long, is up to your game: a long rest needs 6 hours of sleep.

## What changes a rest

| `modifiers` of an effect | What changes                                                                                                                 |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `sleepless`              | A long rest of 4 hours, awake                                                                                                |
| `restless`               | As long as it is exhausted, half of the hit points of the hit dice, and a long rest that heals neither wounds nor exhaustion |
| `wounds`, `exhaustion`   | What the rest cannot give back as long as the effect lasts                                                                   |

The [sewer plague](/fdw-dnd5/guides/gear/#the-contagions) uses `restless`. An effect of your game may also act at the end of a rest: [`onEvent`](/fdw-dnd5/guides/combat/#effects) with `short-rest` or `long-rest`. A long rest tells both.
