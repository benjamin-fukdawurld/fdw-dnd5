---
title: Combat
description: Hit points, conditions, attacks and turns, with @fdw-dnd5/combat.
sidebar:
  order: 6
---

`@fdw-dnd5/combat` makes [creatures](/fdw-dnd5/guides/character/) and their [equipment](/fdw-dnd5/guides/equipment/) fight. The state of the fight is a plain object; the `Combat` class changes it, in the turns of `@fdw-tgk/turn`. Where the rules differ, those of 2024 apply.

The positions, the sides and the end of the fight are up to your game.

## Start a fight

```ts
const doran = createCombatant({
  creature: sheet,
  gear,
  hitPoints: maxHitPoints(sheet),
  deathSaves: true, // without it, a creature dies at 0 hit points
  wielded: ['longsword'],
  ammunition: { shortbow: 20 },
});

const combat = new Combat(randomRoller());
const { state, initiative } = await combat.begin([doran, goblin], {
  goblin: { disadvantage: ['surprised'] },
});
```

`state.turn` holds the order of the turns, `state.combatants` the creatures by id. Your game may add its own fields to the state.

## Play the turns

The game registers what a creature does in `combat.turn.actions`, then runs the turns one by one:

```ts
combat.turn.actions.use({
  source: 'game',
  order,
  middleware: async (ctx) => {
    const result = await combat.attack(ctx, {
      attacker: 'doran',
      target: 'goblin',
      weapon: 'longsword',
      distance: 5,
    });
    if (result.status === 'failure') show(result.reason.code);
    await ctx.next();
  },
});

const result = await combat.turn.run(state);
```

The start of a turn gives back the actions, the reaction and the movement, then rolls the death saving throw of a dying creature. Conditions end at the start or the end of a turn.

`result.value.events` holds what happened: `combat.damaged`, `combat.healed`, `combat.downed`, `combat.died` and `turn.ended`. Empty the list before the next turn.

## The actions

They all take the context of a middleware on the state.

| Method                                       | Effect                                            |
| -------------------------------------------- | ------------------------------------------------- |
| `attack(ctx, request)`                       | Checks, rolls, then applies the damage            |
| `move(ctx, id, feet, { difficult })`         | Uses movement; twice as much when prone           |
| `standUp(ctx, id)`                           | Costs half of the speed                           |
| `dash(ctx, id)`, `dodge(ctx, id)`            | The actions of the same name                      |
| `spend(ctx, id, cost)`                       | Uses an action for what your game does itself     |
| `test(ctx, test)`                            | A saving throw or a check, made with `combatTest` |
| `damage(ctx, request)`, `heal(ctx, request)` | Rolls, then applies                               |
| `change(ctx, id, fn)`                        | Applies one of the functions below to a combatant |

A refused action changes nothing and costs nothing, and the turn goes on. The reason has a `code`:

| Code                                                    | Reason                                             |
| ------------------------------------------------------- | -------------------------------------------------- |
| `combat.not-its-turn`                                   | Only a reaction can be used in the turn of another |
| `combat.spent`, `combat.no-movement`                    | Nothing left this turn                             |
| `combat.incapacitated`, `combat.dead`, `combat.charmed` | The state of the creature, or of its target        |
| `combat.out-of-range`                                   | Beyond the reach or the long range                 |
| `combat.not-wielded`, `combat.no-free-hand`             | The weapon is not in hand, or needs the other one  |
| `combat.no-ammunition`                                  | Nothing left to shoot                              |
| `combat.prevented`                                      | For the effects of your game                       |

## Attack

`distance` is in feet. Beyond the normal range, or with a ranged weapon next to an able enemy, the attack has disadvantage. A weapon with the `thrown` property is thrown when the target is out of reach, and leaves the hand.

- `cost`: `'action'` by default, `'bonusAction'`, `'reaction'`, or `null` for a free attack. One action pays for `attacksPerAction` attacks.
- `twoHands`: with both hands, for a versatile weapon.
- `situation`: advantage, bonuses… Its `difficulty` replaces the armor class, for a target under cover.

`wield(combatant, ids)` takes weapons in hand. A shield takes one hand; a weapon with the `natural` property, such as a bite, takes none.

## Damage

```ts
const { rolls } = rollDice('8d6', roller);
for (const target of targets) {
  await combat.damage(ctx, {
    target,
    parts: [{ dice: '8d6', type: 'fire', rolls }], // rolled once for all
    halved: saved.has(target) ? ['save'] : [],
  });
}
```

Without `rolls`, the pipeline throws the dice. For each type, the damage is halved by `halved`, then by resistance, then doubled by vulnerability. They are given to `createCombatant` in `defenses`.

At 0 hit points, a creature with death saves falls unconscious and prone. Damage beyond that equal to its maximum kills it.

## Conditions

```ts
combat.change(ctx, 'goblin', (goblin) =>
  addCondition(goblin, {
    condition: 'poisoned',
    source: 'doran',
    until: { id: 'doran', round: state.turn.round + 1, phase: 'end' },
  }),
);
```

The conditions act on the tests, the speed and the actions by themselves. Three points need your game:

- a blinded or deafened creature fails the checks that need the sense it lost;
- a frightened creature is taken to see what frightens it;
- a grapple does not end when the two move apart.

`change` also takes `removeCondition`, `exhaust`, `grantTemporary`, `stabilize` and `wield`.

## Effects

An effect goes on one of the pipelines, between two steps:

| Pipeline                   | Steps                                    | On                                         |
| -------------------------- | ---------------------------------------- | ------------------------------------------ |
| `combat.pipelines.test`    | `d20Order`: `roll`, `resolve`            | Every d20 test, with `roller` and `target` |
| `combat.pipelines.damage`  | `damageOrder`: `roll`, `resolve`         | The damage                                 |
| `combat.pipelines.healing` | `healingOrder`: `roll`, `resolve`        | The healing                                |
| `combat.pipelines.attack`  | `attackOrder`: `check`, `roll`, `damage` | The whole state, with `pending.attack`     |

```ts
// Uncanny Dodge
combat.pipelines.damage.use({
  source: 'uncanny-dodge',
  order: before(damageOrder.resolve),
  middleware: async (ctx) => {
    if (ctx.value.target === 'doran') {
      ctx.update((draft) => {
        draft.halved.push('uncanny dodge');
      });
    }
    await ctx.next();
  },
});
```

`combat.removeBySource(source)` removes an effect everywhere. The penalties of an armor are an effect too: `combat.pipelines.test.use(gearEffect('doran', gear))`.
