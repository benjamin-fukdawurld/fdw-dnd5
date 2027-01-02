---
title: Magic
description: Spell slots, castings, components and concentration, with @fdw-dnd5/magic.
sidebar:
  order: 13
---

`@fdw-dnd5/magic` casts spells in a [fight](/fdw-dnd5/guides/combat/), or out of it. The spells are data, given by your game; [`@fdw-dnd5/srd/spells`](#the-spells) has those of the SRD.

```ts
import { Magic, spellSlots } from '@fdw-dnd5/magic';
import { SPELLS } from '@fdw-dnd5/srd/spells';

const magic = new Magic(combat, SPELLS);

// In a turn, or in `combat.outside`:
const run = await magic.cast(ctx, 'mira', 'fireball', {
  distance: 60,
  targets: ['orc', 'goblin'],
});
```

## The caster

What a creature casts is in its sheet, one entry for each class or trait that gives spells. Its slots are resources.

```ts
const mira = createCharacter({
  id: 'mira',
  abilities,
  classes: [{ name: 'wizard', hitDie: 6, level: 5 }],
  spellcasting: [
    {
      id: 'wizard',
      ability: 'intelligence',
      cantrips: ['fire-bolt'],
      prepared: ['magic-missile', 'fireball'],
      book: ['magic-missile', 'fireball', 'detect-magic'],
      focus: 'crystal',
    },
  ],
});
const resources = spellSlots([{ progression: 'full', level: 5 }]);
```

- **`focus`** stands for the materials of a spell. `'worn'` needs no hand, as an amulet. The id of a weapon in hand or of the shield makes it the focus. Any other name, `'pouch'` included, is taken in a free hand.
- **`free`** gives castings without a slot: the resource that each one uses, by spell. Cast with `{ free: true }`.
  A sheet made by [`resolveBuild`](/fdw-dnd5/guides/creation/#the-spells) has them already.
- **`level`** makes the cantrips of a monster grow. A character has the level of its classes.

`spellSlots` adds up the classes: `'full'` for the bard, the cleric, the druid, the sorcerer and the wizard, `'half'` for the paladin and the ranger, and `'pact'` for the warlock, whose slots are apart and come back with a short rest. `spellSlotsOf(resources)` lists them, with what is left.

### Preparing spells

`preparationIssues` says what is wrong with a new list; nothing if it is fine. When the list may change, at a long rest or at a new level, is up to your game.

```ts
const issues = preparationIssues(source, ['fireball', 'magic-missile'], {
  spells: SPELLS,
  count: 9, // in the table of the class
  highest: highestSpellLevel({ progression: 'full', level: 5 }),
});
```

## Casting

| In the request | What it says                                                                                             | By default                        |
| -------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------- |
| `targets`      | Ids, or `{ id, distance, cover, unseen, situation, share }`; `share`, its part of what a Mass Heal gives | The caster, for a spell on itself |
| `distance`     | To the point of origin of an area                                                                        | Not checked                       |
| `slot`         | The slot to use: `slotName(3)`, or `slotName(3, { pact: true })`                                         | The lowest one that is enough     |
| `ritual`       | No slot, 10 minutes longer; from the `book` too                                                          | `false`                           |
| `free`         | No slot, but a use of what gives the spell                                                               | `false`                           |
| `materials`    | The caster has the materials themselves; your game removes those that are consumed                       | `false`: only the focus           |
| `source`       | Which entry of `spellcasting`                                                                            | The first one that has the spell  |
| `aimedAt`      | The key of an area of the map, in place of `targets`, for a spell that dispels                           | None                              |
| `option`       | One of the `options` of the spell: a type of damage, an order, an ability                                | The first one                     |
| `weapon`       | The id of the weapon it is cast with, as True Strike, or on, as Magic Weapon                             | None                              |
| `near`         | Who is around the target, for a spell that bursts there, without a map                                   | Nobody                            |
| `favored`      | Those that the caster spares or helps, for a spell that does two things, as Conjure Celestial            | Nobody                            |

The distance of a target is that of the map, or 5 feet without a map: give it then. For an area, your game says who is inside: [`creaturesIn`](/fdw-dnd5/guides/space/#areas-of-effect) finds them. For darts or rays, fewer targets than darts share them in turn.

The result has the `level` the spell was cast at, its `difficulty`, and an outcome for each target: `affected`, and the `test`, the `damage` or the `healing`.

A higher slot makes the spell stronger by itself. So does the level of the caster for a cantrip.

### Refusals

| Code                                                              | Reason                                           |
| ----------------------------------------------------------------- | ------------------------------------------------ |
| `combat.not-prepared`                                             | Not among its spells                             |
| `combat.no-slot`                                                  | No slot left that is high enough                 |
| `combat.slot-used`                                                | A slot was already used for a spell in this turn |
| `combat.armored`                                                  | In an armor without the training for it          |
| `combat.no-component`                                             | `verbal`, `somatic` (no free hand) or `material` |
| `combat.not-readied`                                              | Only a spell cast with an action can be readied  |
| `combat.too-many-targets`                                         | More than the spell takes at this level          |
| `combat.out-of-range`, `.covered`, `.unseen`, `.charmed`, `.dead` | The target                                       |

A target with `willing: true` does not resist. A creature that the spell cannot affect is no refusal: the slot is used, and nothing happens to it. Whether a target is willing is up to your game.

## Concentration

It is an effect on the caster. It ends:

- when it starts to cast another spell that needs it;
- after a failed constitution saving throw, asked by any damage;
- when it is incapacitated or dies;
- when it wants to: `magic.dismiss(ctx, id, spell)`, which also ends a spell without concentration;
- when the spell has no target left.

What the spell did ends with it. For something else than a spell, `concentrate(combat, ctx, id, { on: 'my-feature' })` does the same: put its effects with `heldBy: id`. These functions are in `@fdw-dnd5/combat`, with `concentrationOf(combatant)`. The saving throw has the `purpose` `'concentration'`, for a feature that helps it.

## Reactions

`Magic` offers a spell cast as a reaction when its moment comes. The `decide` of the `Combat` answers: first a `reaction`, then a `choice` when several slots could pay for it.

| Spell          | When it is offered                                                                                |
| -------------- | ------------------------------------------------------------------------------------------------- |
| Shield         | An attack hits, by weapon or by spell, or a Magic Missile is about to                             |
| Counterspell   | Someone in sight, within 60 feet, casts a spell with components                                   |
| Hellish Rebuke | Someone in sight, within 60 feet, has just dealt damage                                           |
| Feather Fall   | Someone, itself included, is about to be hurt by a [fall](/fdw-dnd5/guides/combat/#jump-and-fall) |

The smites, and Ensnaring Strike, are offered in the same way right after a hit in the caster's own turn, for its bonus action: a `choice` of the slot. Their damage is added to that of the attack.

Only a spell that can really be cast is offered: a reaction left, a slot, a free hand, the range. Without a map, the distance to a target is the one of the request.

- After Shield, the attack is compared to the new armor class: it may miss.
- A countered casting has `counteredBy`, and no outcome. The action is lost, not the slot; a use of `free` is lost.
- An ally may counter a Counterspell. The caster cannot do it with a slot: it has already set one aside in this turn.

## Dispel Magic

It ends the spells that go on on its target. Those of its level or below end at once. For each one above, the caster makes an ability check, with a difficulty of 10 + the level of the spell. The outcome lists them in `dispelled`: the `spell`, its `source`, its `level`, the `test` and whether it `ended`.

A Bless ends on this target only; its other targets keep it. On a map, the area that moves with a creature ends with the others. For an area on the ground, give its key:

```ts
await magic.cast(ctx, 'mira', 'dispel-magic', { aimedAt: 'fog-cloud:orc' });
```

## Use a spell again

Some spells do something on each turn as long as they last: Spiritual Weapon strikes, Call Lightning calls another bolt, Hex goes to another creature.

```ts
await magic.cast(ctx, 'mira', 'spiritual-weapon', { targets: ['orc'] });
// On her next turn, for a bonus action and no slot:
await magic.again(ctx, 'mira', 'spiritual-weapon', { targets: ['goblin'] });
```

It takes the `targets`, the `distance` and the `option` of a casting. Some change target (Telekinesis), some end once used so, as `last` says. `combat.no-follow-up` when the spell is over, or when it costs nothing and was already used in this turn. `MapMagic` has the same method, with its `at`.

`magic.undo(ctx, id, spell, { target })` is for who suffers it: it takes the action to tear the vines of Entangle, to shake a sleeper or to see through an illusion, on itself or on someone within 5 feet. It gives back the check or the saving throw, or `null` when none is needed.

Haste gives an action of its own. `hasten`, of `@fdw-dnd5/srd/spells`, plays it once a turn:

```ts
await hasten(ctx, combat, 'mira', (inner) => combat.dash(inner, 'mira'));
```

## Take more than an action

In a fight, a casting of a minute or more takes the Magic action of every turn: 10 for a minute, 100 for a ritual. Call `cast` again on each turn, with the same spell. As long as the result has `left`, the actions still to come, nothing has happened yet.

The caster concentrates meanwhile. The casting is lost if the concentration ends or if a turn goes by without the action. The slot is used at the very end, on the targets of the last call.

## Ready a spell

```ts
await magic.ready(ctx, 'mira', 'fire-bolt', { trigger: 'The door opens' });
// On the turn of the orc, which opens it:
const run = await magic.release(ctx, 'mira', { targets: ['orc'] });
```

`ready` takes the action and the slot, and holds the spell by concentration until the next turn of the caster. `release` offers the reaction, then casts it; the value is `null` when the caster would rather wait. If the concentration ends first, the spell is lost, with its slot. `readiedOf(combatant)` gives the spell that is held and its `readied` trigger.

## Out of a fight

In [`combat.outside`](/fdw-dnd5/guides/gear/#out-of-a-fight), a long casting makes its time go by for the caster only. A spell other than a cantrip interrupts a rest: tell it to [`longRest`](/fdw-dnd5/guides/rests/#an-interrupted-rest).

## On a map

With a [map](/fdw-dnd5/guides/space/), `MapMagic` takes the place of `Magic`. It works out the distances, the cover, who sees whom and who is in an area, and leaves on the map the areas that last.

```ts
import { MapMagic } from '@fdw-dnd5/magic';

const magic = new MapMagic(space, SPELLS);

await magic.cast(ctx, 'mira', 'fire-bolt', { targets: ['orc'] });
const run = await magic.cast(ctx, 'mira', 'fog-cloud', { at: { x: 6, y: 4 } });
if (run.status === 'success') run.value.area; // 'fog-cloud:mira', in `space.areas`
```

The request is that of `Magic`, without `distance`, and with:

| In the request | What it says                                                                                                                                                         |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `targets`      | Ids, or `{ id, situation }`; not for an area                                                                                                                         |
| `at`           | Where Misty Step or Dimension Door leads, where the area starts, or what a cone, a cube or a line from the caster points to: a point of the grid, or a creature's id |
| `also`         | The other points, for a spell with several areas, as Meteor Swarm or Fire Storm                                                                                      |
| `toward`       | Where a wall or a cube goes from there; away from the caster by default                                                                                              |
| `length`       | Of a wall, when it is shorter than it could be                                                                                                                       |
| `side`         | Of a wall, the side it burns, or where it leaves those it would cut: `'left'` or `'right'` seen from its origin, `'inside'` or `'outside'` of a round one            |
| `types`        | The types of creature it acts on, or that it keeps out, for the spells that ask, as Forbiddance                                                                      |
| `along`        | Who comes along through Dimension Door, from within 5 feet                                                                                                           |
| `aimedAt`      | The key of the area to dispel, or to break as Disintegrate does to a Wall of Force                                                                                   |
| `spared`       | Those that the caster keeps out of it, for a spell that allows it                                                                                                    |
| `on`           | Who carries the object that Light, Darkness or Daylight starts from: the area moves with it                                                                          |

- A wall in the way of a point stops the area on its near side.
- `magic.move(ctx, id, spell, to)` moves what can be, for the action it takes: `combat.too-far`, or `combat.no-area` when nothing is left.
- `magic.dismiss(ctx, id, spell)` ends the spell, and what is on the map.
- `magic.ready` and `magic.release` work as those of `Magic`; `release` takes the `at` and the `targets` of the map.
- `magic.magic` is the `Magic` inside, for its pipeline, or to cast in `combat.outside`, where there is no map.

An area ends with its duration or with the concentration. What it does meanwhile is in the [guide to the map](/fdw-dnd5/guides/space/#areas-that-last).

Without a map, `Magic` casts these spells too. Your game then says who is inside with `targets`, and who comes in later with `magic.affect(ctx, plan, targets)`, where `plan` is what `magic.plan` or the casting gave.

## Walls, wards and doors

The spells of levels 4 to 6 change what the map allows:

- **A solid wall** (Wall of Stone, Wall of Ice, Wall of Force) stops the moves, the lines and the areas. It goes up to the ceiling, and who stands in its way goes to the `side` you say. Its hit points and its breaches are up to your game, which then calls `space.areas.end(ctx, key)`.
- **Globe of Invulnerability** stops the spells from outside up to its level. The area of a spell still goes there, and does nothing to who is inside.
- **Magic Circle, Hallow and Forbiddance** act on the `types` you say.
- **Cloudkill** goes away from its caster by itself, at the start of each of its turns.
- **Dimension Door** needs no sight. Where there is no room, it hurts instead.

```ts
await magic.cast(ctx, 'isha', 'wall-of-force', {
  at: { x: 6.5, y: 1 },
  toward: { x: 6.5, y: 5 },
});
await magic.cast(ctx, 'isha', 'dimension-door', {
  at: { x: 16, y: 1 },
  along: ['lysandre'],
});
```

The [sealed vault](/fdw-dnd5/tutorials/sealed-vault/) plays them.

## The mightiest spells

The spells of levels 7 to 9 bend the rules themselves. On a map:

- **Antimagic Field** follows its caster. Inside, no spell works, old or new: the effects of a spell do nothing, and its areas are not there. All of it comes back outside, if there is time left. Nobody casts there either: `combat.prevented`.
- **Forcecage** holds who is inside, and pushes out who was across its border. Who teleports out makes a saving throw first. `option` says `'cage'`, or `'box'`, which lets nothing through.
- **Delayed Blast Fireball** bursts when it ends, whatever ends it. `magic.dismiss` does it at once.
- **Symbol** waits. When someone sets it off, call `magic.trigger(ctx, key)`, as for a Glyph of Warding.
- **Reverse Gravity** makes everyone fall upward, up to the `ceiling` of the battlefield, and down again when it ends.
- **Prismatic Wall** does what each of its layers says to who goes through. `magic.peel(ctx, key)` destroys the next one, and gives its name.
- **Tsunami and Storm of Vengeance** change at each turn of their caster, by themselves.

Everywhere:

- **Time Stop** gives its caster 2 to 5 more turns in a row. They end when it does something to someone else.
- **Power Word Kill** and **Divine Word** look at the hit points, and ask for no saving throw to kill.
- **Resurrection** weighs on who comes back, less after each long rest.

### Wish

`wish`, of `@fdw-dnd5/srd/spells`, duplicates a spell of level 8 or lower. It takes effect at once, without its components:

```ts
import { wish, wishToll } from '@fdw-dnd5/srd/spells';

await wish(ctx, magic, 'isha', 'heal', { request: { targets: ['bo'] } });
```

For another wish, cast `wish` with one of its `options`. The caster is then under stress: each spell it casts hurts it until its next long rest. `wishToll(roller)` says for how many days its strength falls to 3, and whether it can never wish again. Applying that is up to your game, as is any wish that no option describes.

`magic.produce(ctx, id, spell, request)` does the same without a wish: a spell takes effect without an action, a slot or a component, for a magic item or a trap.

### Teleport

Cast `teleport`, then ask where it leads:

```ts
const run = await teleportAway(ctx, combat, ['isha', 'bo'], 'viewed-once');
if (run.status === 'success') run.value.where; // 'on-target', 'off-target'…
```

Each mishap hurts everyone, then the dice are rolled again. Your game moves the travelers.

The [stolen turns](/fdw-dnd5/tutorials/stolen-turns/) play some of them.

## A spell of your own

What it does is what is filled in: an `attack` or a `save`, then the `damage`, the `healing`, the `temporary` hit points and the `effect` on who is affected.

```ts
const frostLance: Spell = {
  id: 'frost-lance',
  level: 2,
  school: 'evocation',
  classes: ['wizard'],
  range: 90,
  components: { verbal: true, somatic: true },
  attack: 'ranged',
  damage: [{ dice: '3d8', more: '1d8', type: 'cold' }],
  duration: { turn: 'start' },
  effect: { modifiers: { speed: -10 } },
};
const magic = new Magic(combat, { ...SPELLS, 'frost-lance': frostLance });
```

- `options` changes some of it by what the caster chooses, and `from` by the level of the slot, or that of the caster for a cantrip.
- `again` is what [`magic.again`](#use-a-spell-again) does, with its `cost`; `undone`, who may end the effect, and with which check.
- `then` is done next, to those it affected or to whoever is `around` the target.
- `more` is added for each level of the slot above that of the spell, or each time a cantrip grows. `targets.more` does the same for the number of targets.
- `duration` is a time, `'dispelled'`, or the start or the end of the next turn of the caster, or of the target with `of: 'target'`.
- `slays` kills who has no hit points left, and `withers` lowers the maximum of hit points by the damage, until the end of a long rest; `bolsters` raises it.
- `onCaster` is what the caster has meanwhile; `resisted`, what comes over who saves; `undispellable`, for what nothing dispels, or only a casting of the level it gives.
- `kills` kills who it affects, `restores` divides hit points among the targets, and `raises` lets who is prone stand up with its reaction.
- `facing` says what it does to each target, by what it is or by a roll; `favors`, what it does to those the caster has `favored`.
- `effect.as` gives the effect a name of its own, for a spell that leaves several; `definitions` says what each one does.
- `area.count` allows several areas, `joined` keeps them side by side, and `centered` puts a cube all around its point.
- `prone` makes who it affects fall, `push` pushes it away, `disarms` and `distracts` make it lose its weapons or its concentration.
- `cures`, `lifts`, `stabilizes` and `revives` undo conditions, curses and death; `ends` and `refreshes`, other effects by name and exhaustion.
- `targets.object` is for a spell cast at a thing or a place: nobody is asked for.
- `lasting` keeps the `area` on the map: `on`, when the spell acts (`appear`, `enter`, `step`, `start`, `end`), how often with `limit`, the `terrain`, the `light` or the `dark` it makes, what a creature has `inside`, and what it takes to move it (`moves`). `worth` makes it vanish after so much damage, and `typed` asks for the `types`.
- `lasting` also has what the mightiest spells do: `rounds` for what changes at each turn of the caster, `bursts` for what happens at the end, `waits` for what your game triggers, `layers`, `near`, `upward`, and `closed` with `escape` for a cage.
- `save.repeat` lets the target try again at each of its turns.
- `trigger`, with `time: 'reaction'`, says when the spell is offered: `{ on: 'hit' }`, `'hurt'`, `'casting'`, `'fall'`, or `'strike'` for a bonus action after a hit. Without it, your game casts it at the right moment.
- `counters` makes the casting that it reacts to fail; `dispels` ends the spells on its target.
- `definition` makes the effect act on the rolls, as any [definition](/fdw-dnd5/guides/combat/#effects). `endsOn: ['targeted']` ends it with the next attack roll against its bearer.

A middleware on `magic.pipeline` acts on every casting, which is in `pending.casting`. The steps are in `castOrder`: `check`, `act`, `react`, `expend`, `resolve`. One that stops the chain before `expend` spares the slot.

## The spells

`SPELLS` has every cantrip and every spell of the SRD, from level 1 to level 9, with `SPELL_NAMES` in English and French. A spell does by itself what the rules can count: rolls, damage, conditions, areas, light, speeds.

For the rest, `SPELL_TEXTS` has the words of the SRD, in English:

```ts
import { SPELL_TEXTS } from '@fdw-dnd5/srd/spell-texts';

SPELL_TEXTS['silent-image']; // 'You create the image of an object, …'
```

- **Some spells do nothing by themselves**: Prestidigitation, Identify, Augury, Sending… Casting one takes its action, its slot and its components, and starts its concentration. Your game plays the text.
- **Some leave a part of it**: where a creature that flees goes, what a Suggestion says, when a Glyph of Warding goes off. `magic.trigger` then plays the glyph.
- A spell without a text is wholly done by the rules.

Those that make a creature appear, as Find Familiar, Animate Dead, Summon Dragon or Simulacrum, wait for the stat blocks of the monsters: until then, your game adds the creature. Polymorph, Animal Shapes, Shapechange and True Polymorph also leave the form, and the temporary hit points that come with it, to your game.

Not there yet: how many spells each class prepares.
