---
title: Combat
description: Hit points, conditions, attacks and turns, with @fdw-dnd5/combat.
sidebar:
  order: 7
---

`@fdw-dnd5/combat` makes [creatures](/fdw-dnd5/guides/character/) and their [equipment](/fdw-dnd5/guides/equipment/) fight. The state of the fight is a plain object; the `Combat` class changes it, in the turns of `@fdw-tgk/turn`. Where the rules differ, those of 2024 apply.

The end of the fight is up to your game. So are the positions and the sides, unless you put the fight on a [map](/fdw-dnd5/guides/space/), which then works out the distances, the cover, the sight and the opportunity attacks.

## Start a fight

```ts
const doran = createCombatant({
  creature: sheet,
  gear,
  hitPoints: maxHitPoints(sheet),
  deathSaves: true, // without it, a creature dies at 0 hit points
  wielded: ['longsword'],
  ammunition: { arrow: 20 },
});

const combat = new Combat(randomRoller());
const { state, initiative } = await combat.begin([doran, goblin], {
  goblin: { disadvantage: ['surprised'] },
});
```

For a character made with [`resolveBuild`](/fdw-dnd5/guides/creation/), `combatantOf(sheet, { gear })` fills in the rest. Its species and its feats act too with [`TRAITS`](/fdw-dnd5/guides/traits/).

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

`result.value.events` holds what happened: `combat.damaged`, `combat.healed`, `combat.downed`, `combat.knocked-out`, `combat.died`, `combat.revived`, `combat.pushed`, `combat.unseated` and `turn.ended`. Empty the list before the next turn.

## The actions

They all take the context of a middleware on the state.

| Method                                                                      | Effect                                                                                                |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `attack(ctx, request)`                                                      | Checks, rolls, then applies the damage                                                                |
| `move(ctx, id, feet, { movement, difficult, dragging })`                    | Uses movement: see [below](#move)                                                                     |
| `standUp(ctx, id)`                                                          | Costs half of the speed                                                                               |
| `kill(ctx, id)`                                                             | Kills at once, whatever its hit points, unless an effect `outlives` it: then that effect ends instead |
| `playAgain(ctx)`                                                            | Who plays takes another turn right after this one                                                     |
| `jump(ctx, id, { kind, feet, running })`, `fall(ctx, id, feet)`             | See [below](#jump-and-fall)                                                                           |
| `mount(ctx, id, mount)`, `dismount(ctx, id)`                                | See [below](#ride)                                                                                    |
| `knockProne(ctx, id, source)`, `push(ctx, id, by, feet)`, `unseat(ctx, id)` | What happens to a creature against its will, and to who rides it                                      |
| `dash(ctx, id)`, `dodge(ctx, id)`                                           | The actions of the same name                                                                          |
| `disengage(ctx, id)`                                                        | Provokes no opportunity attack this turn                                                              |
| `hide(ctx, id)`, `search(ctx, id, { skill, target })`                       | Hides, or finds who is hidden                                                                         |
| `magic(ctx, id)`                                                            | The Magic action; [`@fdw-dnd5/magic`](/fdw-dnd5/guides/magic/) takes it to cast a spell               |
| `study(ctx, id, { skill })`, `influence(ctx, id, { skill, target })`        | The check of the action; your game decides what follows                                               |
| `help(ctx, id, aid)`, `firstAid(ctx, id, target)`                           | Gives advantage; stabilizes, or wakes up who was knocked out                                          |
| `ready(ctx, id, { trigger, response })`, `trigger(ctx, id)`                 | Waits for something, then acts                                                                        |
| `strike(ctx, test)`                                                         | An attack roll of your own, which the target may react to                                             |
| `interact(ctx, id)`, `utilize(ctx, id)`                                     | Handles an object: once for free, then with the action                                                |
| `changeShield(ctx, id, shield)`                                             | Puts on a shield, or puts down its own with `null`                                                    |
| `grapple`, `shove`, `escape`, `release`                                     | See [below](#grapple-and-shove)                                                                       |
| `leaveReach(ctx, id, threats)`                                              | Offers the opportunity attacks                                                                        |
| `spend(ctx, id, cost)`                                                      | Uses an action for what your game does itself                                                         |
| `spendAttack(ctx, id)`                                                      | Uses one of the attacks of the Attack action                                                          |
| `test(ctx, test)`                                                           | A saving throw or a check, made with `combatTest`                                                     |
| `save(ctx, id, { ability, difficulty })`                                    | A saving throw                                                                                        |
| `damage(ctx, request)`, `heal(ctx, request)`                                | Rolls, then applies                                                                                   |
| `blast(ctx, { attacker, targets, save, parts })`                            | Rolls the damage once, with a saving throw for each target                                            |
| `resize(ctx, id, effect)`                                                   | Puts an effect that changes the size, if the map has the room                                         |
| `change(ctx, id, fn)`                                                       | Applies one of the functions below to a combatant                                                     |
| `apply(ctx, id, effect)`                                                    | Puts an effect on a combatant                                                                         |
| `endOn(ctx, id, event)`                                                     | Ends the effects that an event ends                                                                   |
| `happen(ctx, id, event)`                                                    | Tells of an event, as a rest: the effects act or end, the resources come back                         |
| `use(ctx, id, resource, amount)`                                            | Uses up a resource                                                                                    |
| `recover(ctx, id, event)`                                                   | Gives back the resources that an event does                                                           |
| `react(ctx, id, source, target)`                                            | Offers a reaction, against `target` or not; whether it was used                                       |

Most of them take a `cost`, for a feature that makes the action a bonus action, and those that roll take a `situation`.

A refused action changes nothing and costs nothing, and the turn goes on. The reason has a `code`:

| Code                                                      | Reason                                                                                   |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `combat.not-its-turn`                                     | Only a reaction can be used in the turn of another                                       |
| `combat.spent`, `combat.no-movement`                      | Nothing left this turn                                                                   |
| `combat.incapacitated`, `combat.dead`, `combat.charmed`   | The state of the creature, or of its target                                              |
| `combat.out-of-range`                                     | Beyond the reach or the long range                                                       |
| `combat.not-wielded`, `combat.no-free-hand`               | The weapon is not in hand, or needs the other one                                        |
| `combat.no-ammunition`                                    | Nothing left to shoot                                                                    |
| `combat.shield`                                           | Already has a shield, or none to put down                                                |
| `combat.loading`                                          | The weapon was already fired with this action                                            |
| `combat.no-extra`                                         | Nothing allows this extra attack, or no longer                                           |
| `combat.no-follow-up`                                     | Only after the Attack action, or the Magic action, in the same turn                      |
| `combat.not-melee`                                        | Only a melee attack knocks out                                                           |
| `combat.not-grappled`                                     | There is no grapple to escape, or to drag with                                           |
| `combat.untrained`                                        | Helping with a skill takes a proficiency                                                 |
| `combat.no-resource`                                      | Not enough of a resource                                                                 |
| `combat.no-speed`, `combat.prone`                         | It cannot move that way, or not while prone                                              |
| `combat.too-far`                                          | Beyond what it can jump                                                                  |
| `combat.too-large`                                        | More than one size larger                                                                |
| `combat.covered`                                          | The target is behind a total cover                                                       |
| `combat.mounted`, `combat.not-mounted`, `combat.no-mount` | It rides, it does not, or it cannot ride this creature                                   |
| `combat.controlled`                                       | A controlled mount only dashes, disengages and dodges                                    |
| `combat.blocked`, `combat.occupied`, `combat.in-sight`    | On a [map](/fdw-dnd5/guides/space/): a wall, a creature, an enemy that sees              |
| `combat.no-room`, `combat.lit`                            | No room to grow; the creature is in bright light                                         |
| `combat.not-held`, `combat.unseen`                        | Tied up only when grappled, incapacitated or restrained; the thrower must see its target |
| `combat.no-effect`                                        | It would do nothing to this creature                                                     |
| `combat.no-rest`                                          | In a fight, at 0 hit points, or too soon after a [long rest](/fdw-dnd5/guides/rests/)    |
| `combat.not-prepared`, `combat.no-slot`…                  | Those of a [casting](/fdw-dnd5/guides/magic/#refusals)                                   |
| `combat.prevented`                                        | For the effects of your game                                                             |

## Attack

`distance` is in feet. Beyond the normal range, or with a ranged weapon next to an able enemy, the attack has disadvantage. A weapon with the `thrown` property is thrown when the target is out of reach, and leaves the hand.

- `cost`: `'action'` by default, `'bonusAction'`, `'reaction'`, or `null` for a free attack. One action pays for `attacksPerAction` attacks.
- `twoHands`: with both hands, for a versatile weapon.
- `extra`: an attack that another one allows, in place of `cost` (see below).
- `mastery`: `false` to do without the mastery of the weapon.
- `knockOut`: a melee attack that would bring the target to 0 leaves it unconscious at 1 hit point, until a short rest, some healing or `firstAid`.
- `situation`: advantage, bonuses… Its `difficulty` replaces the armor class.
- `cover`: `'half'` adds 2 to the armor class, `'three-quarters'` adds 5, and `'total'` refuses the attack. For a dexterity saving throw, give `coverBonus('half')` to its `bonuses`.
- `unseen`: `'target'`, `'attacker'` or both, when the light or an obstacle keeps the other from seeing them. The conditions count by themselves.

`wield(combatant, ids)` takes weapons in hand. A shield takes one hand; a weapon with the `natural` property, such as a bite, takes none. Everyone may attack with `unarmed-strike`, which needs no gear.

### Extra attacks

- `extra: 'light'`: after an attack with a light weapon, one more with another light weapon, for the bonus action. The Nick mastery of this second weapon makes it free.
- `extra: 'cleave'`: after a hit with a Cleave weapon, one more on a second creature. Your game checks that it stands next to the first.

They do not add the ability to the damage, unless it is negative. Each one is made once per turn.

### The masteries

The `mastery` of a weapon acts by itself, for a creature that has its id in `gear.training.masteries`:

| Mastery          | What happens                                                             |
| ---------------- | ------------------------------------------------------------------------ |
| `cleave`, `nick` | See above                                                                |
| `graze`          | A miss deals the ability modifier, which nothing raises                  |
| `push`           | A `combat.pushed` event: your game moves the target; nothing above Large |
| `sap`            | Disadvantage on the next attack of the target                            |
| `slow`           | 10 feet less, until your next turn                                       |
| `topple`         | A constitution save, or prone                                            |
| `vex`            | Advantage on your next attack against the target                         |

### Opportunity attacks

Your game knows the positions: it calls `leaveReach` right before the move, with who is close enough and their weapon.

```ts
await combat.leaveReach(ctx, 'goblin', [
  { attacker: 'doran', weapon: 'longsword' },
]);
await combat.move(ctx, 'goblin', 30); // refused if it fell
```

`decide` is asked for each one that has a reaction and sees the creature. Nothing is offered after `disengage`. Do not call it for a creature that is pushed or teleported.

### Grapple and shove

```ts
const doran = { attacker: 'doran', target: 'goblin', distance: 5 };
const { value: save } = await combat.grapple(ctx, doran);
await combat.shove(ctx, { ...doran, effect: 'prone' }); // or 'push'
```

Each one takes the place of an attack, and gives the saving throw of the target back. A grapple needs a free hand, and keeps it busy. It ends with `escape`, with `release`, or when the grappler is incapacitated.

For the grapple of a monster, add the condition with the difficulty of its stat block: `data: { difficulty: 14 }`.

The target must be at most one size larger. A size is in the [sheet](/fdw-dnd5/guides/character/#size-and-senses); without one, a creature is medium.

## Move

```ts
const eagle = createCombatant({ ..., speed: 10, speeds: { fly: 60 } });
await combat.move(ctx, 'eagle', 50, { movement: 'fly' });
```

`movement` is `'walk'` by default, or `'climb'`, `'swim'`, `'fly'`, `'burrow'`. The last two need a speed in `speeds`. What is used with one speed counts for all of them, and an effect that changes the speed changes them all.

Each foot costs one more:

- in a `difficult` terrain, or so many feet more for each foot with a number: `difficult: 3`, through thorns;
- when prone, where a creature can only crawl;
- when climbing or swimming without a speed for it;
- when `dragging` a grappled creature, unless it is tiny or two sizes smaller.

Your game knows who is in the air: when `staysAloft(combatant)` is false, make the creature `fall`. `hover: true`, in `speeds`, keeps it there.

### Jump and fall

- **`jump`** takes a `kind`, `'long'` or `'high'`. `running` counts once the creature has moved 10 feet this turn; without it, a jump goes half as far. `jumpDistance`, from `character`, gives the maximum. With `difficult`, a long jump ends with a check, or prone.
- **`fall`** deals 1d6 for each 10 feet, 20d6 at most, and leaves prone who is hurt. With `liquid: true`, `decide` is asked for a reaction, `dive`, whose check halves the damage.

### Ride

```ts
await combat.mount(ctx, 'mira', 'horse'); // half of the speed of Mira
await combat.move(ctx, 'horse', 60);
```

The mount must be at least one size larger than its rider. Your game checks that it is next to them, and willing.

- **A controlled mount** takes the initiative of its rider, and acts on their turn: it moves, dashes, disengages and dodges. It keeps its own place in the turns, right before the rider, for its effects to end; anything it tries there is refused.
- **An independent mount** keeps its turns and its actions: `{ controlled: false }`.
- **A rider falls off**, prone, when they or their mount fall prone, or when the mount is pushed, unless they succeed on a saving throw. `shove`, the masteries, `fall`, `knockProne` and `push` ask for it. Call `unseat` when your game moves the mount against its will.
- If one of the two dies or falls unconscious, or if the rider is pushed, they are apart at once, with a `combat.unseated` event.

### A load too heavy

`overloaded: true`, on a creature that moves more than it can carry, leaves it 5 feet of speed at most. Your game says so, from its [inventory](/fdw-dnd5/guides/inventory/#weight).

### Underwater

Your game says who is under: `combat.change(ctx, id, (value) => ({ ...value, underwater: true }))`. Then:

- a melee weapon has disadvantage without a swim speed, unless it pierces;
- a shot has disadvantage, and misses beyond the normal range, if the attacker or the target is under;
- fire is resisted.

## The senses

The `senses` of the [sheet](/fdw-dnd5/guides/character/#size-and-senses) act on attacks, within their range: `blindsight` sees without eyes, and `truesight` sees the invisible. `canSee(statusOf(seer), seen, distance)` answers for your game. Light, darkness and tremorsense need a [map](/fdw-dnd5/guides/space/#cover-and-sight).

## Hide, help, be ready

- **`hide`** makes invisible on a success, until the creature attacks or says the words of a spell. The total becomes the difficulty for `search` to find it. Your game says when hiding is possible, and ends the effect when a noise gives the creature away: `endEffect(value, 'hidden')`.
- **`help`** takes `{ target, allies }`, for the next attack of one of the allies against an enemy, or `{ ally, skill }`, for their next check. It lasts until the next turn of the helper.
- **`ready`** keeps the `trigger` as a text. When it happens, your game calls `combat.trigger(ctx, id)`, which offers the reaction. If it returns `true`, do the action with `cost: null`, or `move` for a `response` of `'move'`. For a spell, use [`magic.ready`](/fdw-dnd5/guides/magic/#ready-a-spell).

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

`revive(combatant, hitPoints)` brings a creature back from the dead, with 1 hit point by default. Given to `change`, it also puts it back in the turns, at the same place, with a `combat.revived` event.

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
- a grapple does not end when the two move apart: call `release`. A [map](/fdw-dnd5/guides/space/) does it.

A condition is an effect of its name, which may last until it is removed or end as any [effect](/fdw-dnd5/guides/effects/) does. `change` also takes `removeCondition`, `applyEffect`, `endEffect`, `exhaust`, `grantTemporary`, `stabilize`, `revive` and `wield`.

## Effects

What an [effect](/fdw-dnd5/guides/effects/) does to its bearer is written once, moment by moment, then registered. Whoever bears an effect of this name, in the state, is concerned.

```ts
// Uncanny Dodge
const uncannyDodge: EffectDefinition = {
  id: 'uncanny-dodge',
  onDamageTaken: {
    apply: async (ctx, effect, combat) => {
      const { target } = ctx.value.bearers;
      if (await reactInRoll(ctx, target, effect.id, combat.decide)) {
        ctx.update((draft) => {
          draft.halved.push(effect.id);
        });
      }
    },
  },
};
combat.register(uncannyDodge);
```

| Moment                     | When                                                                                                         | On          |
| -------------------------- | ------------------------------------------------------------------------------------------------------------ | ----------- |
| `onTest`                   | The bearer rolls a d20 test, before the roll                                                                 | The test    |
| `onTargeted`               | An attack is rolled against the bearer                                                                       | The test    |
| `onWitnessed`              | Someone rolled a d20 test, before it is applied                                                              | The test    |
| `onDamageDealt`            | The bearer deals damage, before the roll                                                                     | The damage  |
| `onDamageTaken`            | The bearer takes damage, before it is resolved                                                               | The damage  |
| `onHurt`                   | The bearer has lost hit points                                                                               | The state   |
| `onHealed`                 | The bearer is healed, before the roll                                                                        | The healing |
| `onAttack`                 | The bearer attacks, before the roll                                                                          | The state   |
| `onAttacked`               | An attack is rolled against the bearer, by weapon or spell; it may change `pending.test`                     | The state   |
| `onAimed`                  | The bearer is about to be the target of an attack or of a harmful spell; `pending.aim.lost` keeps it from it | The state   |
| `onTurnStart`, `onTurnEnd` | The turn of the bearer                                                                                       | The state   |
| `onSourceTurnStart`        | The turn of who made it starts                                                                               | The state   |
| `onEvent`                  | `combat.happen` tells the bearer of an event, by name                                                        | The state   |

`onSourceTurnStart` is a plain function, `(ctx, effect, combat, bearer)`.

`order` moves a moment elsewhere in its pipeline.

On the state, `combat.react(ctx, id, name)` offers a reaction. The pipeline of a roll cannot reach the combatants: there, `reactInRoll` and `spendInRoll` write down what is used up in `spent`, and the fight pays it with the roll.

### On the pipelines

What belongs to no creature goes straight on a pipeline, between two steps:

| Pipeline                    | Steps                                               | On                                                    |
| --------------------------- | --------------------------------------------------- | ----------------------------------------------------- |
| `combat.pipelines.test`     | `d20Order`: `roll`, `resolve`                       | Every d20 test, with `roller` and `target`            |
| `combat.pipelines.damage`   | `damageOrder`: `roll`, `resolve`                    | The damage                                            |
| `combat.pipelines.hurt`     | `hurtOrder`: `react`                                | The whole state, with `pending.damage`                |
| `combat.pipelines.healing`  | `healingOrder`: `roll`, `resolve`                   | The healing                                           |
| `combat.pipelines.attack`   | `attackOrder`: `check`, `roll`, `damage`, `mastery` | The whole state, with `pending.attack`                |
| `combat.pipelines.attacked` | `attackedOrder`: `react`                            | The whole state, with the roll in `pending.test`      |
| `combat.pipelines.aim`      | `aimOrder`: `ward`                                  | The whole state, with `pending.aim`                   |
| `combat.pipelines.fall`     | `fallOrder`: `react`                                | The whole state, with `pending.fall`, before it hurts |

```ts
combat.pipelines.test.use({
  source: 'heat',
  order: before(d20Order.roll),
  middleware: async (ctx) => {
    ctx.update((draft) => {
      draft.disadvantage.push('heat');
    });
    await ctx.next();
  },
});
```

`combat.removeBySource(source)` removes it everywhere. The penalties of an armor are one of those: `combat.pipelines.test.use(gearEffect('doran', gear))`.

## Your own actions

```ts
const run = await combat.action(ctx, 'Pray', async (child) => {
  valueOf(child, await combat.spend(child, 'doran', 'action'));
  if (!heard) child.refuse({ code: 'combat.prevented', detail: { by: 'god' } });
  return 'blessed';
});
```

`action` runs several things as one: a refusal undoes them all, and the turn goes on. `valueOf` gives the value of an action, or refuses with it. `movementCost` tells what a move would cost.

A game with its own map sets `combat.placement`, to move those who are pushed or thrown off their mount. It may also give there the distances (`distance`), the shadows (`isShaded`) and the room to grow (`resized`).

## Exchange two initiatives

`swapInitiative(state, 'ana', 'bo')` exchanges their places, before the first turn. A controlled mount follows its rider.

## After the fight

`afterFight(state)` gives the combatants back, for the rest of the adventure: what their effects have left is in seconds again, and the budget of a turn is forgotten.

Then `combat.outside(combatants, fn)` runs the same methods without turns nor costs: see [out of a fight](/fdw-dnd5/guides/gear/#out-of-a-fight). The fire, the lack of air, hunger and thirst are in the [same guide](/fdw-dnd5/guides/gear/#the-hazards), and the [rests](/fdw-dnd5/guides/rests/) in their own.
