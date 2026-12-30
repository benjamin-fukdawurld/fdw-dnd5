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

| Shape       | Sizes, in feet     | From                                    |
| ----------- | ------------------ | --------------------------------------- |
| `sphere`    | `radius`           | `origin`, `elevation`                   |
| `cylinder`  | `radius`, `height` | `origin`, `elevation`                   |
| `cube`      | `size`             | The middle of a side, and a `direction` |
| `cone`      | `length`           | `origin` and `direction`                |
| `line`      | `length`, `width`  | `origin` and `direction`                |
| `emanation` | `distance`         | `from`: a creature, which is not in it  |

An `origin` is a point of the grid: `{ x: 3, y: 3 }` is a corner, `{ x: 3.5, y: 3.5 }` the center of a square. `centerOf(state, id)` gives that of a creature.

A square is in the area when its center is. What is behind a total cover is not. `squaresIn` gives the squares, to show them.
