import { SIZES, type Creature } from '@fdw-dnd5/character';
import {
  Combat,
  concentrationOf,
  createCombatant,
  currentSpeed,
  type CombatRefusal,
  type Context,
} from '@fdw-dnd5/combat';
import type { Decide } from '@fdw-dnd5/effects';
import {
  MapMagic,
  readiedOf,
  spellSlots,
  type CastRequest,
  type MapCastRequest,
} from '@fdw-dnd5/magic';
import {
  Space,
  closestPlace,
  createBattlefield,
  findRoute,
  isInZone,
  squaresIn,
  viewOf,
  type SpaceState,
  type Terrain,
} from '@fdw-dnd5/space';
import { defineOrders, replay } from '@fdw-kit/pipeline';
import { randomRoller } from '@fdw-tgk/dice';
import * as fc from 'fast-check';
import { SPELLS, type SpellId } from './spells.js';
import { SPILLS, lightOil, spill, type SpillId } from './spills.js';

/** The spells of the catalog on a map, one by one, then in fights at random. */

const IDS = Object.keys(SPELLS) as SpellId[];
const LASTING = IDS.filter((id) => SPELLS[id].lasting);
const SIDE = 12;
type Ctx = Context<SpaceState>;
const { act } = defineOrders(['act']);

const caster = (id: string, more: Partial<Creature> = {}): Creature => ({
  id,
  abilities: {
    strength: 10,
    dexterity: 10,
    constitution: 10,
    intelligence: 10,
    wisdom: 16,
    charisma: 10,
  },
  proficiencyBonus: 3,
  saves: [],
  skills: {},
  spellcasting: [
    {
      id: 'mystic',
      ability: 'wisdom',
      cantrips: IDS.filter((spell) => SPELLS[spell].level === 0),
      prepared: IDS.filter((spell) => SPELLS[spell].level > 0),
      focus: 'worn',
      level: 5,
    },
  ],
  ...more,
});

function setUp(seed: number, { reacts = false } = {}) {
  // A small generator of its own, to play the same fight again.
  let last = seed;
  const roller = randomRoller(() => {
    last = (last * 48271) % (2 ** 31 - 1);
    return last / (2 ** 31 - 1);
  });
  // Half of the time, when it may.
  const decide: Decide = (kind) =>
    (kind === 'reaction' && reacts && roller(2) === 1 ? true : null) as never;
  const combat = new Combat<SpaceState>(roller, { decide });
  const space = new Space(combat);
  for (const one of SPILLS) space.areas.register(one);
  return { combat, space, magic: new MapMagic(space, SPELLS) };
}

async function open(tokens: Record<string, { x: number; y: number }>) {
  const world = setUp(7);
  let { state } = await world.space.begin(
    Object.keys(tokens).map((id) =>
      createCombatant({
        creature: caster(id),
        hitPoints: 200,
        resources: spellSlots([{ progression: 'full', level: 9 }]),
      }),
    ),
    createBattlefield({
      grid: { width: 40, height: 9, tiles: {} },
      tokens,
    }),
  );
  return {
    ...world,
    state: () => state,
    turn: async (fn: (ctx: Ctx, id: string) => unknown = () => null) => {
      world.combat.turn.actions.use({
        source: 'test',
        order: act,
        middleware: async (ctx) => {
          await fn(ctx, ctx.value.turn.current as string);
          await ctx.next();
        },
      });
      const run = await world.combat.turn
        .run({ ...state, events: [] })
        .finally(() => world.combat.turn.removeBySource('test'));
      if (run.status === 'failure') throw new Error(run.reason.code);
      state = run.value;
    },
  };
}

/** Cast by whoever plays first, with the state right after. */
async function after(spell: SpellId, request: MapCastRequest) {
  const { magic, turn } = await open({
    ana: { x: 2, y: 4 },
    bo: { x: 8, y: 4 },
  });
  let seen: { state: SpaceState; id: string } | undefined;
  await turn(async (ctx, id) => {
    const run = await magic.cast(ctx, id, spell, request);
    if (run.status === 'failure') throw new Error(run.reason.code);
    seen = { state: ctx.value, id };
  });
  const { state, id } = seen as { state: SpaceState; id: string };
  return { state, id, area: state.space.areas[`${spell}:${id}`] };
}

describe('each spell that lasts on the map', () => {
  const middle = { x: 8.5, y: 4.5 };

  it('fog cloud hides, farther with a higher slot', async () => {
    const { state, area } = await after('fog-cloud', { at: middle });
    expect(area.zone).toMatchObject({ shape: 'sphere', radius: 20 });
    expect(viewOf(state, 'ana', 'bo')).toBeNull();
    const higher = await after('fog-cloud', {
      at: middle,
      slot: 'spell-slot:3',
    });
    expect(higher.area.zone).toMatchObject({ radius: 60 });
  });

  it('darkness hides, and daylight lights up', async () => {
    const dark = await after('darkness', { at: middle });
    expect(viewOf(dark.state, 'ana', 'bo')).toBeNull();
    expect(dark.area).toMatchObject({ dark: true, dispels: 2, level: 2 });
    const day = await after('daylight', { at: middle });
    expect(day.area).toMatchObject({ light: 'bright', dispels: 3, level: 3 });
    expect(day.area.heldBy).toBeUndefined();
    expect(day.area.glowing.length).toBeGreaterThan(day.area.squares.length);
  });

  it('grease covers 10 feet, moonbeam is a high beam', async () => {
    const grease = await after('grease', { at: { x: 9, y: 5 } });
    expect(grease.area.squares).toHaveLength(4);
    expect(grease.area.terrain).toEqual({ difficult: true });
    const beam = await after('moonbeam', { at: { x: 5.5, y: 4.5 } });
    expect(beam.area.zone).toMatchObject({ radius: 5, height: 40 });
    expect(beam.area.light).toBe('dim');
  });

  it('spirit guardians slow down who comes close', async () => {
    const { magic, space, turn, state } = await open({
      ana: { x: 2, y: 4 },
      bo: { x: 8, y: 4 },
    });
    let first = '';
    await turn(async (ctx, id) => {
      first = id;
      const run = await magic.cast(ctx, id, 'spirit-guardians');
      expect(run.status).toBe('success');
    });
    await turn(async (ctx, id) => {
      const { x, y } = ctx.value.space.tokens[first];
      const path = [1, 2, 3].map((step) => ({
        x: x === 2 ? 8 - step : 2 + step,
        y,
      }));
      await space.move(ctx, id, path);
      expect(ctx.value.space.tokens[id]).toMatchObject({ x: 5, y });
      const one = ctx.value.combatants[id];
      expect(one.hitPoints.current).toBeLessThan(200);
      expect(currentSpeed(one)).toBe(15);
    });
    expect(state().space.areas).not.toEqual({});
  });

  it('a wall of fire is 60 feet long, and hides what is behind', async () => {
    const { state, area } = await after('wall-of-fire', {
      at: { x: 5.5, y: 0 },
      toward: { x: 5.5, y: 9 },
    });
    expect(area.squares).toEqual(Array.from({ length: 9 }, (_, y) => `5,${y}`));
    expect(area.zone).toMatchObject({ length: 60, height: 20 });
    expect(viewOf(state, 'ana', 'bo')).toBeNull();
  });
});

const cell = fc.record({
  x: fc.nat({ max: SIDE - 1 }),
  y: fc.nat({ max: SIDE - 1 }),
});
const terrain = fc.constantFrom<Terrain>(
  { solid: true },
  { difficult: true },
  { cover: 'half' },
);
const who = fc.nat({ max: 3 });
const slot = fc.option(fc.integer({ min: 1, max: 5 }));
const action = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      do: fc.constantFrom('cast' as const),
      spell: fc.constantFrom(...LASTING),
      to: cell,
      who,
      slot,
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      do: fc.constantFrom('cast' as const),
      spell: fc.constantFrom(...IDS),
      to: cell,
      who,
      slot,
    }),
  },
  {
    weight: 5,
    arbitrary: fc.record({ do: fc.constantFrom('move' as const), to: cell }),
  },
  fc.record({
    do: fc.constantFrom('shift', 'push', 'teleport', 'dismiss'),
    to: cell,
    who,
  }),
  {
    weight: 3,
    arbitrary: fc.record({
      do: fc.constantFrom('ready' as const),
      spell: fc.constantFrom(...IDS),
      to: cell,
    }),
  },
  {
    weight: 4,
    arbitrary: fc.record({
      do: fc.constantFrom('release', 'dispel'),
      to: cell,
      who,
    }),
  },
  fc.record({
    do: fc.constantFrom('spill' as const),
    what: fc.constantFrom<SpillId>('caltrops', 'ball-bearings', 'oil'),
    to: cell,
  }),
  fc.record({ do: fc.constantFrom('light' as const), to: cell }),
);
interface Action {
  do: string;
  to: { x: number; y: number };
  spell?: SpellId;
  who?: number;
  slot?: number | null;
  what?: SpillId;
}

/** What the rules promise of the areas, after any action. */
function check(state: SpaceState) {
  const { combatants, space } = state;
  for (const { id, source, heldBy, zone, squares, ...area } of Object.values(
    space.areas,
  )) {
    expect(area.entered).toEqual([]);
    expect(squares).toEqual(
      squaresIn(state, zone).map(({ x, y }) => `${x},${y}`),
    );
    const inside = Object.keys(space.tokens).filter(
      (one) => !area.spared.includes(one) && isInZone(state, zone, one),
    );
    expect(area.inside).toEqual(inside);
    if (heldBy !== undefined) {
      expect(concentrationOf(combatants[heldBy])?.data['on']).toBe(id);
    }
    if (!area.effect) continue;
    for (const one of inside) {
      expect(combatants[one].effects).toContainEqual(
        expect.objectContaining({ id, source }),
      );
    }
  }
  // Nobody keeps what it had inside.
  for (const [one, { effects }] of Object.entries(combatants)) {
    for (const { id, source } of effects) {
      if (id !== 'spirit-guardians') continue;
      expect(space.areas[`${id}:${source}`].inside).toContain(one);
    }
  }
}

it('a fight on a map full of spells, at random, follows the rules', async () => {
  const done = new Set<string>();
  const refused = new Set<string>();
  await fc.assert(
    fc.asyncProperty(
      fc.array(fc.tuple(cell, terrain), { maxLength: 15 }),
      fc.array(
        fc.record({
          at: cell,
          size: fc.constantFrom(...SIZES.slice(1, 4)),
          hitPoints: fc.integer({ min: 5, max: 80 }),
        }),
        { minLength: 2, maxLength: 4 },
      ),
      fc.array(action, { minLength: 4, maxLength: 24 }),
      fc.constantFrom('bright', 'dark'),
      fc.integer({ min: 1, max: 2 ** 31 - 2 }),
      async (tiles, setups, actions, ambient, seed) => {
        const { combat, space, magic } = setUp(seed, { reacts: true });
        const all = setups.map(({ size, hitPoints }, index) =>
          createCombatant({
            creature: caster(`c${index}`, { size }),
            hitPoints,
            deathSaves: index % 2 === 0,
            resources: spellSlots([{ progression: 'full', level: 9 }]),
          }),
        );
        const combatants = Object.fromEntries(
          all.map((one) => [one.creature.id, one]),
        );
        let field = createBattlefield({
          grid: {
            width: SIDE,
            height: SIDE,
            tiles: Object.fromEntries(
              tiles.map(([{ x, y }, tile]) => [`${x},${y}`, tile]),
            ),
          },
          ambient,
        });
        for (const [index, { at }] of setups.entries()) {
          const id = `c${index}`;
          const place = closestPlace({ combatants, space: field }, id, at);
          if (!place) return fc.pre(false);
          const token = { ...place, elevation: 0, side: null };
          field = { ...field, tokens: { ...field.tokens, [id]: token } };
        }

        const play = async (
          ctx: Ctx,
          id: string,
          { do: what, spell = 'grease', to, who: rank = 0, ...rest }: Action,
        ): Promise<{ status: string; reason?: CombatRefusal } | null> => {
          const other = `c${rank % setups.length}`;
          const point = { x: to.x + 0.5, y: to.y + 0.5 };
          switch (what) {
            case 'cast': {
              const { area, range } = SPELLS[spell];
              const request: MapCastRequest & Pick<CastRequest, 'slot'> = {
                ...(area
                  ? { at: point }
                  : range !== 'self' && {
                      targets: [other],
                    }),
                ...(rest.slot && { slot: `spell-slot:${rest.slot}` }),
                materials: true,
                // Never on itself.
                toward: { x: SIDE + 1, y: SIDE + 1 },
              };
              return magic.cast(ctx, id, spell, request);
            }
            case 'ready':
              return magic.ready(ctx, id, spell, {
                trigger: 'any',
                materials: true,
              });
            case 'release': {
              const held = readiedOf(ctx.value.combatants[other]);
              if (!held) return null;
              const { area, range } = SPELLS[held.spell as SpellId];
              const run = await magic.release(ctx, other, {
                ...(area
                  ? { at: point }
                  : range !== 'self' && { targets: [id] }),
                toward: { x: SIDE + 1, y: SIDE + 1 },
              });
              if (run.status === 'success' && run.value) done.add('released');
              return run;
            }
            case 'dispel': {
              const [key] = Object.keys(ctx.value.space.areas);
              if (key === undefined) return null;
              const run = await magic.cast(ctx, id, 'dispel-magic', {
                aimedAt: key,
              });
              if (run.status === 'success' && !run.value.counteredBy) {
                const [{ affected }] = run.value.outcomes;
                expect(Object.hasOwn(ctx.value.space.areas, key)).toBe(
                  !affected,
                );
              }
              return run;
            }
            case 'move': {
              const route = findRoute(ctx.value, id, to);
              if (route) await space.move(ctx, id, route.path);
              return null;
            }
            case 'shift':
              return magic.move(ctx, id, 'moonbeam', point);
            case 'push':
              await combat.push(ctx, other, { x: point.x, y: 0 }, 15);
              return null;
            case 'teleport':
              return space.teleport(ctx, other, to);
            case 'dismiss':
              return magic.dismiss(ctx, id, 'grease');
            case 'spill':
              return spill(space, ctx, id, rest.what as SpillId, point);
            default: {
              const [oil] = Object.entries(ctx.value.space.areas).find(
                ([, area]) => area.id === 'oil',
              ) ?? [undefined];
              if (oil) lightOil(space, ctx, oil);
              return null;
            }
          }
        };

        const left = [...actions];
        combat.turn.actions.use({
          source: 'test',
          order: act,
          middleware: async (ctx) => {
            for (const next of left.splice(0, 3)) {
              const id = ctx.value.turn.current as string;
              const before = ctx.value;
              const run = await play(ctx, id, next);
              if (run?.status === 'failure') {
                refused.add((run.reason as CombatRefusal).code);
                expect(ctx.value).toEqual(before);
              } else done.add(next.do === 'cast' ? `${next.spell}` : next.do);
              check(ctx.value);
            }
            await ctx.next();
          },
        });
        let { state } = await space.begin(all, field);
        while (left.length > 0 && state.turn.current !== null) {
          const run = await combat.turn.run(state);
          if (run.status === 'failure') throw new Error(run.reason.code);
          expect(replay(state, run.journal)).toEqual(run.value);
          check(run.value);
          state = JSON.parse(JSON.stringify({ ...run.value, events: [] }));
        }
      },
    ),
    { numRuns: 200 },
  );
  for (const spell of LASTING) expect(done).toContain(spell);
  for (const one of ['ready', 'released', 'dispel']) {
    expect(done).toContain(one);
  }
  expect(refused).toContain('combat.no-area');
}, 60_000);
