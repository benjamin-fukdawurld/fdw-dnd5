---
title: Map
description: Positions, movement, cover, light and areas of effect, with @fdw-dnd5/space.
sidebar:
  order: 8
---

`@fdw-dnd5/space` puts a [fight](/fdw-dnd5/guides/combat/) on a map of 5-foot squares. It works out what `combat` otherwise asks your game: the distances, the cover, who sees whom, who may strike a creature that runs away. It is optional.

## Set up a map

```ts
const { grid, marks } = parseGrid<Terrain>(
  `
    #######
    #m.~.o#
    #######
  `,
  { '#': { solid: true }, '~': { difficult: true } },
);
const battlefield = createBattlefield({
  grid,
  ambient: 'dim', // 'bright' by default
  lights: { torch: { at: 'mira', bright: 20, dim: 20 } },
  tokens: {
    mira: { ...marks['m'][0], side: 'heroes' },
    orc: { ...marks['o'][0], side: 'monsters' },
  },
});

const combat = new Combat<SpaceState>(roller, { decide });
const space = new Space(combat);
const { state } = await space.begin([mira, orc], battlefield);
```

`parseGrid` comes from [`@fdw-tgk/grid`](https://benjamin-fukdawurld.github.io/fdw-tgk/guides/grid/). The map is in `state.space`: plain data, undone with a refused action like the rest.

Every creature of the fight has a token. A large creature is placed by its first square, the top left one. Those of the same `side` are allies; without a side, a creature is the enemy of everyone.

A square may be:

| Field       | Effect                                                                      |
| ----------- | --------------------------------------------------------------------------- |
| `solid`     | A wall, up to the ceiling                                                   |
| `opaque`    | Hides what is behind, without stopping anyone                               |
| `difficult` | Each foot costs one more, except when flying                                |
| `cover`     | `'half'` or `'three-quarters'`, for who is behind it                        |
| `obscured`  | `'lightly'` or `'heavily'`, by fog or foliage                               |
| `opening`   | The largest size that goes through freely; one size larger squeezes through |

## Play on the map

`space` has the actions that depend on the positions. They take the place of those of `combat`, without the `distance`, the `cover` and `unseen`. The others stay on `combat`.

| Method                                           | What the map adds                                                                                 |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `attack(ctx, request)`                           | The distance, the cover, the light, any enemy next to a shooter                                   |
| `grapple`, `shove`                               | The distance; a creature that is pushed moves                                                     |
| `move(ctx, id, path, { movement, dragging })`    | See [below](#move)                                                                                |
| `jump(ctx, id, to, { running })`                 | A long jump, in a straight line                                                                   |
| `mount(ctx, id, mount)`, `dismount(ctx, id, to)` | Within 5 feet; the rider then moves with the mount                                                |
| `help`, `firstAid`                               | Within 5 feet                                                                                     |
| `hide(ctx, id)`                                  | Refused with `combat.in-sight` when an enemy sees the creature                                    |
| `search(ctx, id, { skill, target })`             | Harder in a dim light, failed when nothing is seen; `sight: false` to use the ears                |
| `teleport(ctx, id, to, { within, sight })`       | To the closest free place, without provoking anyone; `within` some feet, and in view with `sight` |
| `rise(ctx, id, feet)`                            | Falls upward so high, or up to the `ceiling` of the battlefield, which hurts                      |
| `fall(ctx, id, { to })`                          | From its elevation down to the floor, or to `to`                                                  |
| `put(ctx, id, place)`                            | Moves a creature, without any rule                                                                |

`combat.push(ctx, id, by, feet, { pull })`, and the masteries that use it, move the creature by themselves: straight away from `by`, a creature or a point, until something stops it.

On the map, a grapple also ends when the two are more than 5 feet apart, or more than the `reach` in the data of the effect.

`combat.resize` makes a creature grow if there is room, moving it a little if it has to; if not, `combat.no-room`.

## Move

```ts
const route = findRoute(ctx.value, 'mira', { x: 4, y: 1 });
if (route) {
  const { path, attacks, refusal } = await space.move(ctx, 'mira', route.path);
}
```

`findRoute` gives the cheapest way to a square, `squaresInReach` all those where a creature may still end its move. A path may also come from the player, square by square.

- A path that is not possible is refused as a whole: `combat.blocked` by a wall, `combat.occupied` by a creature, `combat.no-movement`…
- **Opportunity attacks** are offered on the way to the enemies that see the creature leave their reach. If one stops it, `path` says how far it went, and `refusal` why. What was done stays done.
- **Other creatures**: one goes through the space of an ally, of an incapacitated or tiny creature, or of one two sizes larger or smaller, but does not stay there. A halfling also goes through that of any larger creature. Who still ends its turn in the space of another falls prone.
- **An area that lasts** acts on who comes in. The move stops if the creature falls prone or is moved elsewhere. `findRoute` counts its difficult terrain, but does not avoid the danger.
- **A large creature** squeezes into a corridor made for one size smaller, as in a difficult terrain.
- **In the air**, a step may also go 5 feet up or down: `{ x, y, elevation }`. Your game makes a creature fall when `staysAloft` is false.

An enemy strikes with the first weapon that reaches, then with its hands. To choose: `new Space(combat, { opportunity: (weapons, attacker) => weapons[0] })`.

## Cover and sight

| Function                           | Answer                                                                          |
| ---------------------------------- | ------------------------------------------------------------------------------- |
| `distanceBetween(state, a, b)`     | In feet, counted in squares                                                     |
| `coverFrom(state, origin, target)` | From a creature or a point: `null`, `'half'`, `'three-quarters'`, `'total'`     |
| `lightAt(state, cell)`             | `'bright'`, `'dim'` or `'dark'`                                                 |
| `viewOf(state, seer, target)`      | `'clear'`, `'dim'` or `null`, with the light, the fog, the walls and the senses |
| `sees(state, seer, target)`        | The same, with the conditions: blinded, invisible                               |
| `perceives(state, seer, target)`   | It sees it, or feels it through the ground with `tremorsense`                   |
| `watchersOf(state, id)`            | The enemies that keep a creature from hiding                                    |

**Cover.** Lines go from a corner of the attacker to the four corners of a square of the target; the attacker has the best corner. Walls give half cover when they stop one or two lines, three-quarters for three, total for all. A low wall or a creature in the way gives its own.

**Light.** A light goes all around, or in a cone with a `direction`, as a bullseye lantern. The [guide to the gear](/fdw-dnd5/guides/gear/#the-lights) has those of the SRD.

**Sight.** Darkvision makes the darkness dim, and a dim light bright, within its range. Blindsight and truesight do without light. A halfling can also hide when a larger creature is on the straight line between it and who watches. In the dark, an attack against who is not seen has disadvantage, and one from who is not seen has advantage.

## Areas of effect

```ts
const cone = {
  shape: 'cone',
  length: 15,
  ...aim(ctx.value, 'mira', 'orc'), // from the edge of her space
};
for (const { id, cover } of creaturesIn(ctx.value, cone)) {
  const situation = { difficulty: 13, ...coverSituation(cover) };
  // a dexterity saving throw, then the damage
}
```

| Shape       | Sizes, in feet                             | From                                     |
| ----------- | ------------------------------------------ | ---------------------------------------- |
| `sphere`    | `radius`                                   | `origin`, `elevation`                    |
| `cylinder`  | `radius`, `height`                         | `origin`, `elevation`                    |
| `cube`      | `size`                                     | The middle of a side, and a `direction`  |
| `cone`      | `length`                                   | `origin` and `direction`                 |
| `line`      | `length`, `width`, and `height` for a wall | `origin` and `direction`                 |
| `square`    | `size`                                     | The middle, `origin`: flat on the ground |
| `emanation` | `distance`                                 | `from`: a creature, which is not in it   |

An `origin` is a point of the grid: `{ x: 3, y: 3 }` is a corner, `{ x: 3.5, y: 3.5 }` the center of a square. `centerOf(state, id)` gives that of a creature.

A square is in the area when its center is. What is behind a total cover is not. `squaresIn` gives the squares, to show them.

## Areas that last

A fog, a wall of fire, caltrops: `space.areas` keeps them on the map. The [spells](/fdw-dnd5/guides/magic/#on-a-map) and the [gear](/fdw-dnd5/guides/gear/#on-a-map) add theirs. For one of your own:

```ts
space.areas.register({
  id: 'swamp-gas',
  on: ['enter', 'end'],
  limit: 'turn',
  affect: async (ctx, area, id, combat) => {
    await combat.damage(ctx, {
      target: id,
      parts: [{ dice: '1d6', type: 'poison' }],
    });
  },
});

const key = space.areas.add(ctx, {
  id: 'swamp-gas',
  zone: { shape: 'sphere', origin: { x: 6, y: 4 }, radius: 10 },
  until: { seconds: 60 },
  terrain: { obscured: 'lightly' },
});
```

**When it acts.** `enter`: a creature comes in, even pushed, or the area moves into its space. `step`: who is inside moves by one square. `start` and `end`: those of the turn of who is inside. `limit` counts them: once per `turn` for all of them, or only the first `entry` of a turn; each time by default. Whoever is there when it appears is up to what makes it appear.

| Field              | Effect                                                                                                                  |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `terrain`          | `difficult`, `opaque`, `obscured`, `solid` or `cover`, for all of its squares; `clear` with `solid` lets see through it |
| `dark`             | A magical darkness: no light and no darkvision goes through, only truesight, or blindsight                              |
| `light`            | `'dim'` or `'bright'`; with `glow`, a dim light so many feet around a sphere                                            |
| `level`            | That of its spell. `dispels` is the highest level it ends where light and darkness overlap                              |
| `sheds`            | The `bright` and `dim` light around its origin, in feet, as one of the `lights`                                         |
| `follows`          | The creature it moves with, `{ id, x, y }`, and how far its origin is; `space.areas.attach` changes it                  |
| `effect`           | The `conditions` and `modifiers` of who is inside, as long as it stays                                                  |
| `binds`            | What its definition puts on a creature, under the same `id`, ends outside                                               |
| `beside`           | Another zone where only the end of a turn counts, or its start with `besideOn`                                          |
| `types`            | The only types of creature it does something to                                                                         |
| `bars`             | Those that do not walk in: of these `types`, or all `but` these                                                         |
| `shields`          | The highest level of the spells from outside that do nothing inside                                                     |
| `anchors`          | Nobody teleports `'in'`, or neither in nor out, `'both'`                                                                |
| `drifts`           | How far it goes from its `source` at the start of each of its turns                                                     |
| `carries`, `sinks` | A wave: it takes along who is inside as it drifts, and loses so many feet of height at each turn                        |
| `closed`           | `'cage'` stops who walks in or out; `'box'`, everything                                                                 |
| `escape`           | The saving throw of who would teleport out                                                                              |
| `quells`           | No magic works inside; an area with a `level` is not there, unless it is `steady`                                       |
| `partOf`           | The key of another area, with which it ends                                                                             |
| `spared`           | Those it does nothing to                                                                                                |
| `until`            | When it ends; `heldBy` ties it to the [concentration](/fdw-dnd5/guides/magic/#concentration) of a creature instead      |

- An `emanation` moves with its creature. `space.areas.move(ctx, key, zone)` moves the others in a straight line, through who is on the way. `space.areas.end(ctx, key)` ends one, as a wind does with a fog.
- The methods of `space` make the areas act by themselves. After a `put` of your game, call `space.areas.settle(ctx)`; if not, they act at the end of the turn.
- A `solid` area is a wall: it stops the moves, the lines and the other areas, whose squares come back when it goes. `space.clear(ctx, accept)` takes out who is caught in it when it appears, to the closest place that `accept` allows.
- Its zone may be a `ring`, the wall of a round tower: its `radius` is the outer one, and its `width` goes inside.
- `space.expel(ctx, key)` pushes out of a `closed` area who is across its border. `isInAntimagic(state, id)` says whether magic works on a creature.
- `space.areas.change(ctx, key, changes)` changes its `terrain`, its `light`, its `effect` or its duration as it lasts.
- In its definition, `sweep` acts on everyone at once at the moments that `sweeps` names: `'source-start'` and `'source-end'`, the turn of its source, or `'ended'`, when it goes. After ending an area outside of an action of the map, call `await space.areas.settle(ctx)`.
- Its squares are in `state.space.areas[key].squares`, as `'6,4'`, to show them.
- To see through it or not is counted flat, from the floor to the ceiling, as the walls. Who is inside counts the heights.
