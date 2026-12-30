import { SIZES, sizeOf } from '@fdw-dnd5/character';
import {
  Combat,
  createCombatant,
  revive,
  type Combatant,
} from '@fdw-dnd5/combat';
import type { Decide } from '@fdw-dnd5/effects';
import { createGear, type Weapon } from '@fdw-dnd5/equipment';
import { defineOrders, replay } from '@fdw-kit/pipeline';
import { randomRoller } from '@fdw-tgk/dice';
import { cellKey, type Grid } from '@fdw-tgk/grid';
import * as fc from 'fast-check';
import {
  Space,
  canPass,
  closestPlace,
  createBattlefield,
  creaturesIn,
  distanceBetween,
  findRoute,
  fitAt,
  occupantsAt,
  othersOn,
  squaresIn,
  squaresInReach,
  tokenOf,
  type SpaceState,
  type Terrain,
  type Zone,
} from '../index.js';

/** Whole fights on random maps: what must hold whatever the players do. */

const IDS = ['ana', 'bo', 'cy', 'dee'];
const SIDE = 9;

const weapon = (id: string, more: Partial<Weapon> = {}): Weapon => ({
  id,
  category: 'martial',
  ranged: false,
  damage: '1d8',
  damageType: 'slashing',
  properties: [],
  ...more,
});
const gear = createGear({
  weapons: [
    weapon('pike', { properties: ['reach'], mastery: 'push' }),
    weapon('axe', { mastery: 'cleave' }),
    weapon('bow', { ranged: true, range: { normal: 20, long: 40 } }),
  ],
  training: { armor: [], weapons: ['martial'], masteries: ['pike', 'axe'] },
});

const cell = fc.record({
  x: fc.nat({ max: SIDE - 1 }),
  y: fc.nat({ max: SIDE - 1 }),
});
const terrain = fc.constantFrom<Terrain>(
  { solid: true },
  { solid: true },
  { difficult: true },
  { cover: 'half' },
  { obscured: 'heavily' },
  { opening: 'small' },
);
const grid = fc
  .array(fc.tuple(cell, terrain), { maxLength: 25 })
  .map((tiles): Grid<Terrain> => ({
    width: SIDE,
    height: SIDE,
    tiles: Object.fromEntries(tiles.map(([at, tile]) => [cellKey(at), tile])),
  }));

const fighters = fc.array(
  fc.record({
    size: fc.constantFrom(...SIZES.slice(0, 5)),
    hitPoints: fc.integer({ min: 1, max: 40 }),
    deathSaves: fc.boolean(),
    wielded: fc.constantFrom<string[]>([], ['pike'], ['axe'], ['bow']),
    side: fc.constantFrom('one', 'two', null),
    senses: fc.constantFrom({}, { darkvision: 60 }, { blindsight: 10 }),
    at: cell,
  }),
  { minLength: 2, maxLength: IDS.length },
);

// A number stands for a combatant: the one of that rank, modulo their count.
const who = fc.nat({ max: IDS.length - 1 });
const feet = fc.integer({ min: 0, max: 4 }).map((squares) => squares * 5);
const action = fc.oneof(
  { weight: 4, arbitrary: fc.record({ do: fc.constant('move'), to: cell }) },
  fc.record({ do: fc.constant('drag'), to: cell, target: who }),
  fc.record({ do: fc.constant('jump'), to: cell }),
  fc.record({ do: fc.constant('teleport'), to: cell, target: who }),
  {
    weight: 3,
    arbitrary: fc.record({
      do: fc.constantFrom('pike', 'axe', 'bow', 'cleave'),
      target: who,
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      do: fc.constantFrom('grapple', 'shove', 'mount', 'dismount', 'hide'),
      target: who,
    }),
  },
  fc.record({ do: fc.constantFrom('push', 'pull'), target: who, feet }),
  fc.record({ do: fc.constantFrom('dash', 'stand', 'revive'), target: who }),
);
type Action = { do: string; target?: number; feet?: number } & {
  to?: { x: number; y: number };
};

/** What the rules promise of a map, at any time. */
function check(state: SpaceState): void {
  for (const id of othersOn(state)) {
    const { creature, riding, effects } = state.combatants[id];
    const token = tokenOf(state, id);
    if (riding) {
      const { x, y } = state.space.tokens[id];
      expect({ x, y }).toEqual({ x: token.x, y: token.y });
      continue;
    }
    expect(fitAt(state.space, sizeOf(creature), token)).not.toBeNull();
    for (const { conditions, source } of effects) {
      if (!conditions.includes('grappled') || source === null) continue;
      expect(distanceBetween(state, id, source)).toBeLessThanOrEqual(5);
    }
  }
}

describe('a whole fight on a map, at random', () => {
  it('keeps the rules of the map after every action', async () => {
    await fc.assert(
      fc.asyncProperty(
        grid,
        fighters,
        fc.array(action, { minLength: 1, maxLength: 40 }),
        fc.constantFrom('bright', 'dim', 'dark'),
        fc.integer({ min: 1, max: 2 ** 31 - 2 }),
        async (map, setups, actions, ambient, seed) => {
          // A small generator of its own, to play the same fight again.
          let last = seed;
          const roller = randomRoller(() => {
            last = (last * 48271) % (2 ** 31 - 1);
            return last / (2 ** 31 - 1);
          });
          const decide: Decide = (kind) =>
            (kind === 'reaction' ? true : null) as never;
          const combat = new Combat<SpaceState>(roller, { decide });
          const space = new Space(combat);

          // Puts each one in the closest place left; some maps have none.
          let field = createBattlefield({ grid: map, ambient });
          const all: Record<string, Combatant> = {};
          setups.forEach(({ at, side, size, senses, ...input }, index) => {
            const id = IDS[index];
            const placed = createCombatant({
              ...input,
              gear,
              creature: {
                id,
                size,
                senses,
                abilities: {
                  strength: 16,
                  dexterity: 12,
                  constitution: 10,
                  intelligence: 10,
                  wisdom: 10,
                  charisma: 10,
                },
                proficiencyBonus: 2,
                saves: [],
                skills: {},
              },
            });
            const state = {
              combatants: { ...all, [id]: placed },
              space: field,
            };
            const place = closestPlace(state, id, at);
            if (!place) return;
            all[id] = placed;
            const token = { ...at, ...place, elevation: 0, side };
            field = { ...field, tokens: { ...field.tokens, [id]: token } };
          });
          const ids = Object.keys(all);
          fc.pre(ids.length > 1);

          const play = async (
            ctx: Parameters<Space['move']>[0],
            id: string,
            { do: what, target = 0, to = { x: 0, y: 0 }, feet = 0 }: Action,
          ) => {
            const other = ids[target % ids.length];
            const strike = { attacker: id, target: other };
            const before = ctx.value;
            const walk = async (dragging?: string) => {
              const route = findRoute(ctx.value, id, to, { dragging });
              if (!route) return null;
              const { moved } = ctx.value.combatants[id].budget;
              const { path, refusal, attacks } = await space.move(
                ctx,
                id,
                route.path,
                { dragging },
              );
              if (!refusal && attacks.length === 0) {
                expect(tokenOf(ctx.value, id)).toMatchObject(to);
                expect(ctx.value.combatants[id].budget.moved - moved).toBe(
                  route.feet,
                );
              }
              if (refusal && attacks.length === 0 && path.length === 0) {
                expect(ctx.value).toEqual(before);
              }
              return null;
            };
            switch (what) {
              case 'move':
                return walk();
              case 'drag':
                return walk(other);
              case 'jump': {
                const { refusal, attacks } = await space.jump(ctx, id, to, {
                  running: true,
                });
                if (refusal && attacks.length === 0) {
                  expect(ctx.value).toEqual(before);
                }
                return null;
              }
              case 'teleport':
                return space.teleport(ctx, other, to);
              case 'cleave':
                return space.attack(ctx, {
                  ...strike,
                  weapon: 'axe',
                  extra: 'cleave',
                });
              case 'grapple':
                return space.grapple(ctx, strike);
              case 'shove':
                return space.shove(ctx, { ...strike, effect: 'push' });
              case 'mount':
                return other === id ? null : space.mount(ctx, id, other);
              case 'dismount':
                return space.dismount(ctx, id);
              case 'hide':
                return space.hide(ctx, id);
              case 'push':
              case 'pull':
                await combat.push(ctx, other, id, feet, {
                  pull: what === 'pull',
                });
                return null;
              case 'dash':
                return combat.dash(ctx, id);
              case 'stand':
                return combat.standUp(ctx, id);
              case 'revive':
                combat.change(ctx, other, (value) =>
                  value.dead ? revive(value) : value,
                );
                return null;
              default:
                return space.attack(ctx, { ...strike, weapon: what });
            }
          };

          const { act } = defineOrders(['act']);
          const left = [...actions];
          combat.turn.actions.use({
            label: 'Act',
            source: 'test',
            order: act,
            middleware: async (ctx) => {
              for (const next of left.splice(0, 4)) {
                const id = ctx.value.turn.current as string;
                const before = ctx.value;
                const run = await play(ctx, id, next as Action);
                if (run?.status === 'failure') {
                  expect(ctx.value).toEqual(before);
                }
                check(ctx.value);
              }
              await ctx.next();
            },
          });

          let { state } = await space.begin(Object.values(all), field);
          // The last two may die in the same turn.
          while (left.length > 0 && state.turn.current !== null) {
            const run = await combat.turn.run(state);
            if (run.status === 'failure') throw new Error(run.reason.code);
            expect(replay(state, run.journal)).toEqual(run.value);
            expect(JSON.parse(JSON.stringify(run.value))).toEqual(run.value);
            check(run.value);
            state = { ...run.value, events: [] };
          }
        },
      ),
      { numRuns: 150 },
    );
  }, 60_000);

  it('gives routes and areas that agree with the map', async () => {
    await fc.assert(
      fc.property(grid, fighters, cell, cell, (map, setups, origin, toward) => {
        const combatants: Record<string, Combatant> = {};
        let space = createBattlefield({ grid: map });
        setups.forEach(({ at, side, size }, index) => {
          const id = IDS[index];
          const added = createCombatant({
            hitPoints: 1,
            creature: {
              id,
              size,
              abilities: {
                strength: 10,
                dexterity: 10,
                constitution: 10,
                intelligence: 10,
                wisdom: 10,
                charisma: 10,
              },
              proficiencyBonus: 2,
              saves: [],
              skills: {},
            },
          });
          const all = { ...combatants, [id]: added };
          const place = closestPlace({ combatants: all, space }, id, at);
          if (!place) return;
          combatants[id] = added;
          const token = { ...at, ...place, elevation: 0, side };
          space = { ...space, tokens: { ...space.tokens, [id]: token } };
        });
        const state = { combatants, space };
        for (const id of othersOn(state)) {
          // One in seven, which is enough and much faster.
          const ends = squaresInReach(state, id).filter((_, i) => i % 7 === 0);
          for (const { cell: end, feet: cost } of ends) {
            const route = findRoute(state, id, end);
            expect(route?.feet).toBe(cost);
            expect(cost).toBeLessThanOrEqual(30);
            expect(occupantsAt(state, id, end)).toEqual([]);
            for (const step of route?.path ?? []) {
              for (const met of occupantsAt(state, id, step)) {
                expect(canPass(state, id, met)).toBe(true);
              }
            }
          }
        }

        const sphere: Zone = { shape: 'sphere', origin, radius: 20 };
        const direction = { x: toward.x - origin.x + 0.5, y: toward.y + 0.5 };
        const cone: Zone = { shape: 'cone', origin, direction, length: 20 };
        const inSphere = new Set(squaresIn(state, sphere).map(cellKey));
        for (const square of squaresIn(state, cone)) {
          expect(map.tiles[cellKey(square)]?.solid).toBeFalsy();
          // No farther than its corner.
          expect(
            Math.hypot(square.x + 0.5 - origin.x, square.y + 0.5 - origin.y),
          ).toBeLessThanOrEqual(4 * Math.hypot(1, 0.5) + 1e-9);
        }
        for (const { id } of creaturesIn(state, sphere)) {
          const { x, y } = tokenOf(state, id);
          const spread = [0, 1, 2].flatMap((dx) =>
            [0, 1, 2].map((dy) => cellKey({ x: x + dx, y: y + dy })),
          );
          expect(spread.some((key) => inSphere.has(key))).toBe(true);
        }
      }),
      { numRuns: 60 },
    );
  }, 60_000);
});
