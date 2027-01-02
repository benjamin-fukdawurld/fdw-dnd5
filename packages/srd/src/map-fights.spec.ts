import { SIZES, skillCheck, type Creature } from '@fdw-dnd5/character';
import {
  Combat,
  concentrationOf,
  createCombatant,
  combatTest,
  currentSpeed,
  type CombatRefusal,
  type Context,
} from '@fdw-dnd5/combat';
import type { Decide } from '@fdw-dnd5/effects';
import { createGear } from '@fdw-dnd5/equipment';
import {
  MapMagic,
  readiedOf,
  spellSlots,
  type CastRequest,
  type MapCastRequest,
  type Spell,
  type SpellDeeds,
} from '@fdw-dnd5/magic';
import {
  Space,
  closestPlace,
  createBattlefield,
  findRoute,
  isInAntimagic,
  isInZone,
  isQuellable,
  squaresIn,
  viewOf,
  type SpaceState,
  type Terrain,
} from '@fdw-dnd5/space';
import { defineOrders, replay } from '@fdw-kit/pipeline';
import { randomRoller, type Roller } from '@fdw-tgk/dice';
import * as fc from 'fast-check';
import { SPELLS, type SpellId } from './spells.js';
import { WEAPONS } from './weapons.js';
import { SPILLS, lightOil, spill, type SpillId } from './spills.js';

/** The spells of the catalog on a map, one by one, then in fights at random. */

const IDS = Object.keys(SPELLS) as SpellId[];
/** What a spell does with each of its options. */
const shapesOf = (id: SpellId): SpellDeeds[] =>
  Object.values(SPELLS[id].options ?? { only: {} }).map((option) => ({
    ...SPELLS[id],
    ...option,
  }));
const LASTING = IDS.filter((id) => shapesOf(id).some(({ lasting }) => lasting));
const MOVED = LASTING.filter((id) => SPELLS[id].lasting?.moves);
const SIDE = 12;
type Ctx = Context<SpaceState>;
type Point = { x: number; y: number };

/** What a spell needs, cast at a point or at someone. */
function aimed(
  id: SpellId,
  at: Point,
  target: string,
  { again, option }: { again?: Spell['again']; option?: string } = {},
): MapCastRequest {
  const { options = {}, from = {} } = SPELLS[id];
  const chosen = option ?? Object.keys(options)[0];
  const spell: Partial<Spell> & SpellDeeds = {
    ...SPELLS[id],
    ...options[chosen],
    ...from[SPELLS[id].level],
    ...again,
    ...again?.options?.[chosen],
  };
  const { range, area, weapon, trigger, targets, teleports, lasting } = spell;
  const strikes = trigger?.on === 'strike';
  const isSelf = range === 'self' && !weapon && !strikes;
  // Never right at itself.
  if (area) {
    return {
      at: range === 'self' ? { x: at.x + 0.3, y: at.y } : at,
      ...(lasting?.typed && !again && { types: ['humanoid', 'fiend'] }),
    };
  }
  if (teleports) return { at };
  return isSelf || targets?.object || again?.same ? {} : { targets: [target] };
}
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

function setUp(
  seed: number,
  { reacts = false, dice }: { reacts?: boolean; dice?: Roller } = {},
) {
  // A small generator of its own, to play the same fight again.
  let last = seed;
  const roller =
    dice ??
    randomRoller(() => {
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

async function open(
  tokens: Record<string, { x: number; y: number }>,
  {
    dice,
    is = {},
  }: { dice?: Roller; is?: Record<string, Partial<Creature>> } = {},
) {
  const world = setUp(7, { dice });
  let { state } = await world.space.begin(
    Object.keys(tokens).map((id) =>
      createCombatant({
        creature: caster(id, is[id]),
        hitPoints: 200,
        resources: spellSlots([{ progression: 'full', level: 11 }]),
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

describe('a spell on the map, turn after turn', () => {
  type World = Awaited<ReturnType<typeof open>>;
  /** Who casts first, at the point where the other one is, or near it. */
  async function start(
    spell: SpellId,
    request: (
      points: { me: Point; other: Point },
      ids: string[],
    ) => MapCastRequest,
    apart = 6,
  ) {
    const world = await open({
      ana: { x: 2, y: 4 },
      bo: { x: 2 + apart, y: 4 },
    });
    let ids: string[] = [];
    await world.turn(async (ctx, me) => {
      const other = me === 'ana' ? 'bo' : 'ana';
      ids = [me, other];
      const middle = (id: string) => {
        const { x, y } = ctx.value.space.tokens[id];
        return { x: x + 0.5, y: y + 0.5 };
      };
      const points = { me: middle(me), other: middle(other) };
      const run = await world.magic.cast(ctx, me, spell, {
        materials: true,
        ...request(points, ids),
      });
      if (run.status === 'failure') throw new Error(run.reason.code);
    });
    const [me, other] = ids;
    return { ...world, me, other };
  }
  const areaOf = ({ state }: World, key: string) => state().space.areas[key];
  const isIn = ({ state }: World, id: string, effect: string) =>
    state().combatants[id].effects.some((one) => one.id === effect);

  it('a light moves with who carries it, until a darkness', async () => {
    const world = await start('light', () => ({ on: 'bo' }), 1);
    const { magic, turn, me, other } = world;
    const key = `light:${me}`;
    const { zone } = areaOf(world, key);
    await turn(async (ctx, id) => {
      const { y, x } = ctx.value.space.tokens[id];
      await world.space.move(ctx, id, [{ x, y: y + 1 }]);
      const moved = ctx.value.space.areas[key].zone;
      if (id === 'bo') expect(moved).not.toEqual(zone);
      else expect(moved).toEqual(zone);
      const at = { x: 3.5, y: 4.5 };
      const dark = await magic.cast(ctx, id, 'darkness', { at });
      expect(dark.status).toBe('success');
      expect(ctx.value.space.areas[key]).toBeUndefined();
    });
    expect(other).not.toBe(me);
  });

  it('a misty step goes where it sees', async () => {
    const { state, me } = await start('misty-step', ({ me: { x } }) => ({
      at: { x: Math.floor(x), y: 0 },
    }));
    expect(state().space.tokens[me].y).toBe(0);
    const far = start('misty-step', () => ({ at: { x: 20, y: 4 } }));
    await expect(far).rejects.toThrow();
  });

  it('silence mutes who is inside, only as long as it is', async () => {
    const world = await start('silence', ({ other }) => ({ at: other }));
    const { magic, combat, turn, other, me } = world;
    expect(isIn(world, other, 'silence')).toBe(true);
    await turn(async (ctx) => {
      const run = await magic.cast(ctx, other, 'healing-word', {
        targets: [other],
      });
      expect(run).toMatchObject({ reason: { code: 'combat.no-component' } });
      const boom = {
        target: other,
        parts: [{ dice: '9', type: 'thunder' as const }],
      };
      expect(await combat.damage(ctx, boom)).toMatchObject({
        value: { result: { total: 0 } },
      });
      await world.space.teleport(ctx, other, { x: 30, y: 4 });
    });
    expect(isIn(world, other, 'silence')).toBe(false);
    expect(areaOf(world, `silence:${me}`)).toBeDefined();
  });

  it('to pass without trace helps the caster and those around', async () => {
    const world = await start('pass-without-trace', () => ({}), 2);
    const { combat, turn, me, other } = world;
    expect(isIn(world, me, 'pass-without-trace')).toBe(true);
    await turn(async (ctx) => {
      const one = ctx.value.combatants[other];
      const roll = async (skill: 'stealth' | 'arcana') => {
        const test = skillCheck(one.creature, skill, { difficulty: 10 });
        const run = await combat.test(ctx, combatTest(one, test));
        return run.status === 'success' ? run.value.bonuses : [];
      };
      const bonus = { label: 'pass-without-trace', value: 10 };
      expect(await roll('stealth')).toContainEqual(bonus);
      expect(await roll('arcana')).not.toContainEqual(bonus);
    });
  });

  it('a web lets go of who leaves it', async () => {
    const world = await start('web', ({ other: { x, y } }) => ({
      at: { x: x + 2, y },
      toward: { x: 40, y },
    }));
    const { turn, other, me, space, combat } = world;
    expect(areaOf(world, `web:${me}`).terrain).toEqual({
      difficult: true,
      obscured: 'lightly',
    });
    await turn(async (ctx) => {
      combat.apply(ctx, other, {
        id: 'web',
        source: me,
        conditions: ['restrained'],
        heldBy: me,
      });
      await space.teleport(ctx, other, { x: x(world, other) + 3, y: 4 });
      expect(ctx.value.combatants[other].effects.length).toBeGreaterThan(0);
      await space.teleport(ctx, other, { x: 1, y: 0 });
      expect(
        ctx.value.combatants[other].effects.some(({ id }) => id === 'web'),
      ).toBe(false);
    });
  });
  const x = ({ state }: World, id: string) => state().space.tokens[id].x;

  it('spikes hurt at each step', async () => {
    const world = await start('spike-growth', ({ other }) => ({ at: other }));
    const { turn, other, state } = world;
    const { max } = state().combatants[other].hitPoints;
    // It was there when they grew.
    expect(state().combatants[other].hitPoints.current).toBe(max);
    await turn(async (ctx, id) => {
      const { x: from, y } = ctx.value.space.tokens[id];
      const away = from < 5 ? -1 : 1;
      await world.space.move(ctx, id, [
        { x: from + away, y },
        { x: from + 2 * away, y },
      ]);
      const lost = max - ctx.value.combatants[id].hitPoints.current;
      expect(lost).toBeGreaterThanOrEqual(4);
      expect(lost).toBeLessThanOrEqual(16);
    });
  });

  it('a gust pushes, and turns with its caster', async () => {
    const world = await start(
      'gust-of-wind',
      ({ other }) => ({ at: other }),
      3,
    );
    const { turn, me, magic } = world;
    const key = `gust-of-wind:${me}`;
    const { zone } = areaOf(world, key);
    await turn();
    await turn(async (ctx) => {
      const run = await magic.move(ctx, me, 'gust-of-wind', { x: 2.7, y: 0 });
      expect(run.status).toBe('success');
      expect(ctx.value.space.areas[key].zone).not.toEqual(zone);
      expect(ctx.value.combatants[me].budget.bonusAction).toBe(false);
    });
    expect(areaOf(world, key).follows).toMatchObject({ id: me });
  });

  it('a flaming sphere rolls, and burns who ends its turn beside', async () => {
    const world = await start('flaming-sphere', ({ other: { x, y } }) => ({
      at: { x, y: y - 1 },
    }));
    const { turn, me, other, state, magic } = world;
    expect(state().combatants[other].hitPoints.current).toBe(200);
    await turn();
    expect(state().combatants[other].hitPoints.current).toBeLessThan(200);
    const before = state().combatants[other].hitPoints.current;
    await turn(async (ctx) => {
      const { x: at, y } = ctx.value.space.tokens[other];
      const to = { x: at + 0.5, y: y + 0.5 };
      const run = await magic.move(ctx, me, 'flaming-sphere', to);
      expect(run.status).toBe('success');
    });
    expect(state().combatants[other].hitPoints.current).toBeLessThan(before);
  });

  it('a pack of animals moves for free', async () => {
    const world = await start('conjure-animals', ({ me }) => ({
      at: { x: me.x, y: 2 },
    }));
    const { turn, me, magic } = world;
    await turn();
    await turn(async (ctx) => {
      const { x: at } = ctx.value.space.tokens[me];
      const run = await magic.move(ctx, me, 'conjure-animals', {
        x: at + 1.5,
        y: 5,
      });
      expect(run.status).toBe('success');
      expect(ctx.value.combatants[me].budget).toMatchObject({
        action: true,
        bonusAction: true,
      });
    });
  });

  it('a stinking cloud takes the turn of who starts there', async () => {
    const world = await start('stinking-cloud', ({ other }) => ({ at: other }));
    const { turn, other, state } = world;
    let lost = false;
    for (let round = 0; round < 4; round += 1) {
      await turn((ctx, id) => {
        if (id !== other || !isIn2(ctx.value, id)) return;
        lost = true;
      });
      expect(isIn2(state(), other)).toBe(false);
    }
    expect(lost).toBe(true);
  });
  const isIn2 = (state: SpaceState, id: string) =>
    state.combatants[id].effects.some((one) => one.id === 'stinking-cloud');

  it('a magic circle holds the undead off', async () => {
    const combat = await open({ ana: { x: 2, y: 4 }, bo: { x: 4, y: 4 } });
    const { space, magic } = combat;
    await combat.turn(async (ctx) => {
      const { area, ...circle } = SPELLS['magic-circle'];
      expect(area?.height).toBe(20);
      const inside = circle.options?.['undead'].lasting?.inside;
      combat.combat.apply(ctx, 'bo', { id: 'magic-circle', ...inside });
      combat.combat.change(ctx, 'ana', (value) => ({
        ...value,
        creature: { ...value.creature, type: 'undead' },
      }));
      const run = await space.attack(ctx, {
        attacker: 'ana',
        target: 'bo',
        weapon: 'unarmed-strike',
        cost: null,
      });
      expect(run.status).toBe('failure');
      const near = await combat.combat.attack(ctx, {
        attacker: 'ana',
        target: 'bo',
        weapon: 'unarmed-strike',
        distance: 5,
        cost: null,
      });
      expect(near).toMatchObject({
        value: { test: { disadvantage: ['magic-circle'] } },
      });
      expect(magic.spells).toBe(SPELLS);
    });
  });
});

describe('the walls and the wards of levels 4 to 6', () => {
  /** Ana, bo and cy in that order; a 10, or the highest of a die. */
  async function table(
    places: Record<string, Point>,
    is: Record<string, Partial<Creature>> = {},
  ) {
    const rolls: number[] = [];
    const world = await open(places, {
      dice: (faces) => rolls.shift() ?? Math.min(10, faces),
      is,
    });
    const { state, turn, magic, space } = world;
    return {
      ...world,
      rolls,
      at: (id: string) => state().space.tokens[id],
      hp: (id: string) => state().combatants[id].hitPoints.current,
      has: (id: string, spell: string) =>
        state().combatants[id].effects.some((one) => one.id === spell),
      areas: () => Object.keys(state().space.areas),
      /** The turn of the next one, who casts, or walks. */
      cast: (spell: SpellId, request: MapCastRequest = {}) =>
        turn(async (ctx, id) => {
          const run = await magic.cast(ctx, id, spell, {
            materials: true,
            ...request,
          });
          if (run.status === 'failure') throw new Error(run.reason.code);
        }),
      walk: (...path: Point[]) =>
        turn(async (ctx, id) => {
          const run = await space.move(ctx, id, path);
          if (run.refusal) throw new Error(run.refusal.code);
        }),
    };
  }
  const row = (y: number, ...xs: number[]) => xs.map((x) => ({ x, y }));

  it('a wall of force lets see, and stops everything', async () => {
    const { cast, turn, space, state, magic, areas } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 8, y: 4 },
    });
    const across = { at: { x: 5.5, y: 0 }, toward: { x: 5.5, y: 9 } };
    await cast('wall-of-force', across);
    expect(viewOf(state(), 'ana', 'bo')).toBe('clear');
    expect(findRoute(state(), 'bo', { x: 2, y: 4 })).toBeNull();
    await turn(async (ctx, id) => {
      const run = await magic.cast(ctx, id, 'hold-monster', {
        targets: ['ana'],
        materials: true,
      });
      expect(run).toMatchObject({ reason: { code: 'combat.covered' } });
      const step = await space.move(ctx, id, row(4, 7, 6, 5));
      expect(step.refusal).not.toBeNull();
    });
    const [key] = areas();
    await turn();
    await cast('dispel-magic', { aimedAt: key });
    expect(areas()).toEqual([key]);
    await turn();
    await cast('disintegrate', { aimedAt: key });
    expect(areas()).toEqual([]);
  });

  it('a wall of ice pushes aside who it hurts', async () => {
    const { cast, at, hp } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 5, y: 4 },
    });
    const across = { at: { x: 5.5, y: 0 }, toward: { x: 5.5, y: 9 } };
    // Seen from its origin, going down the map, the east is on the left.
    await cast('wall-of-ice', { ...across, side: 'left' });
    expect(hp('bo')).toBe(140);
    expect(at('bo').x).toBe(6);
  });

  it('a dome closes on who is inside', async () => {
    const { cast, state } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 10, y: 4 },
    });
    await cast('wall-of-force', { at: 'bo', option: 'dome', side: 'inside' });
    expect(findRoute(state(), 'bo', { x: 14, y: 4 })).toBeNull();
    expect(findRoute(state(), 'ana', { x: 6, y: 4 })).not.toBeNull();
  });

  it('thorns tear who goes through, very slowly', async () => {
    const { cast, turn, space, hp, state } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 8, y: 4 },
    });
    const across = { at: { x: 6.5, y: 0 }, toward: { x: 6.5, y: 9 } };
    await cast('wall-of-thorns', across);
    expect(viewOf(state(), 'ana', 'bo')).toBeNull();
    await turn(async (ctx, id) => {
      // 5 feet, 20 in the wall, then 5.
      const { refusal } = await space.move(ctx, id, row(4, 7, 6, 5));
      expect(refusal).toBeNull();
      expect((await space.move(ctx, id, row(4, 4))).refusal).not.toBeNull();
    });
    expect(hp('bo')).toBe(144);
  });

  it('a barrier of blades covers, and cuts', async () => {
    const { cast, turn, magic, walk, hp } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 8, y: 4 },
    });
    const across = { at: { x: 5.5, y: 0 }, toward: { x: 5.5, y: 9 } };
    await cast('blade-barrier', across);
    await turn(async (ctx, id) => {
      const run = await magic.cast(ctx, id, 'sacred-flame', {
        targets: ['ana'],
      });
      if (run.status === 'failure') throw new Error(run.reason.code);
      expect(run.value.targets[0].cover).toBe('three-quarters');
    });
    await turn();
    await walk(...row(4, 7, 6, 5));
    expect(hp('bo')).toBe(140);
  });

  it('a poisonous fog drifts away from its caster', async () => {
    const { cast, turn, state, hp } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 13, y: 4 },
    });
    await cast('cloudkill', { at: { x: 7, y: 4.5 } });
    expect(hp('bo')).toBe(200);
    await turn();
    await turn();
    const [{ zone }] = Object.values(state().space.areas);
    expect(zone).toMatchObject({ origin: { x: 9 } });
    // It came over bo, who breathes it again at the end of its turn.
    expect(hp('bo')).toBe(200);
    await turn();
    await turn();
    expect(hp('bo')).toBe(160);
    await turn();
    expect(hp('bo')).toBe(120);
  });

  it('an elemental holds one creature at a time', async () => {
    const { cast, turn, walk, has, hp, rolls } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 10, y: 4 },
      cy: { x: 10, y: 6 },
    });
    await cast('conjure-elemental', { at: { x: 8, y: 5 }, option: 'water' });
    await walk(...row(4, 9, 8));
    expect([hp('bo'), has('bo', 'conjure-elemental')]).toEqual([136, true]);
    // Next to it, but its arms are full.
    await turn();
    expect(hp('cy')).toBe(200);
    await turn();
    await turn();
    expect(hp('bo')).toBe(104);
    await turn();
    await turn();
    // Restrained, it rolls twice.
    rolls.push(20, 20);
    await turn();
    expect([hp('bo'), has('bo', 'conjure-elemental')]).toEqual([104, false]);
    await walk(...row(6, 9));
    // It was too far when its turn started.
    expect(has('cy', 'conjure-elemental')).toBe(false);
  });

  it('an elemental hurts once who it has just caught', async () => {
    const { cast, turn, hp, has } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 9, y: 4 },
    });
    await cast('conjure-elemental', { at: { x: 8, y: 4 }, option: 'fire' });
    expect(hp('bo')).toBe(200);
    await turn();
    expect([hp('bo'), has('bo', 'conjure-elemental')]).toEqual([136, true]);
  });

  it('elementals strengthen the hits of their caster around it', async () => {
    const { cast, turn, space, combat, hp } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 3, y: 4 },
    });
    await cast('conjure-minor-elementals', { slot: 'spell-slot:5' });
    const hit = async (ctx: Ctx, attacker: string, target: string) => {
      const run = await space.attack(ctx, {
        ...{ attacker, target, weapon: 'unarmed-strike', cost: null },
        situation: { automatic: 'success' },
      });
      expect(run.status).toBe('success');
    };
    await turn(async (ctx) => {
      await hit(ctx, 'ana', 'bo');
      await hit(ctx, 'bo', 'ana');
    });
    expect([hp('ana'), hp('bo')]).toEqual([199, 175]);
    // Not what hurts without a hit.
    await turn(async (ctx) => {
      const parts = [{ dice: '5', type: 'cold' as const }];
      await combat.damage(ctx, { target: 'bo', attacker: 'ana', parts });
    });
    expect(hp('bo')).toBe(170);
  });

  it('an aura of life raises who has fallen', async () => {
    const { cast, turn, combat, hp, has } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 5, y: 4 },
      cy: { x: 20, y: 4 },
    });
    await cast('aura-of-life', { spared: ['cy'] });
    expect([has('ana', 'aura-of-life'), has('bo', 'aura-of-life')]).toEqual([
      true,
      true,
    ]);
    await turn(async (ctx) => {
      combat.change(ctx, 'bo', (value) => ({
        ...value,
        hitPoints: { ...value.hitPoints, current: 0 },
      }));
    });
    await turn();
    await turn();
    await turn();
    expect(hp('bo')).toBe(1);
  });

  it('a guardian vanishes once it has dealt 60', async () => {
    const { cast, walk, hp, areas, turn } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 12, y: 4 },
    });
    await cast('guardian-of-faith', { at: { x: 9, y: 5 } });
    await walk(...row(4, 11));
    expect(hp('bo')).toBe(180);
    await turn();
    await turn();
    expect([hp('bo'), areas().length]).toEqual([160, 1]);
    await turn();
    await turn();
    expect([hp('bo'), areas().length]).toEqual([140, 0]);
  });

  it('an antilife shell keeps the living out, not its caster in', async () => {
    const { cast, turn, space, areas, walk, magic } = await table(
      { ana: { x: 2, y: 4 }, bo: { x: 8, y: 4 }, cy: { x: 8, y: 6 } },
      { cy: { type: 'undead' } },
    );
    await cast('antilife-shell');
    await turn(async (ctx, id) => {
      const run = await space.move(ctx, id, row(4, 7, 6, 5, 4));
      expect(run.refusal).toMatchObject({ code: 'combat.prevented' });
    });
    await walk(...row(6, 7, 6, 5, 4));
    await walk(...row(4, 3));
    expect(areas()).toHaveLength(1);
    await turn();
    await turn();
    await turn(async (ctx) => {
      expect(magic.spells).toBe(SPELLS);
      await space.move(ctx, 'ana', row(4, 4, 5, 6));
    });
    // It went over bo.
    expect(areas()).toEqual([]);
  });

  it('a globe stops the lesser spells from outside', async () => {
    const { cast, hp } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 12, y: 4 },
    });
    await cast('globe-of-invulnerability');
    await cast('fireball', { at: { x: 2.5, y: 4.5 } });
    expect(hp('ana')).toBe(200);
    // From inside, nothing is stopped.
    await cast('fireball', { at: 'bo' });
    expect(hp('bo')).toBe(152);
    await cast('freezing-sphere', { at: { x: 2.5, y: 4.5 } });
    expect(hp('ana')).toBe(140);
  });

  it('a forbidden place hurts some types, and nobody appears in it', async () => {
    const { turn, magic, space, combat, hp, state } = await table(
      { ana: { x: 2, y: 4 }, bo: { x: 29, y: 4 }, cy: { x: 31, y: 7 } },
      { bo: { type: 'fiend' } },
    );
    let area: string | null = null;
    // Cast long ago.
    await turn(async (ctx) => {
      const { lasting } = SPELLS.forbiddance;
      const shape = magic.magic.plan(ctx, 'ana', 'forbiddance', {
        materials: true,
        slot: 'spell-slot:6',
      });
      area = space.areas.add(ctx, {
        id: 'forbiddance',
        source: 'ana',
        level: 6,
        zone: { shape: 'square', size: 100, origin: { x: 14, y: 4.5 } },
        types: ['fiend'],
        anchors: lasting?.anchors,
        data: { ...shape },
      });
      for (const [id, x] of [
        ['bo', 10],
        ['cy', 11],
      ] as const) {
        const run = await space.teleport(ctx, id, { x, y: 7 });
        expect(run.status).toBe('failure');
      }
      expect(combat).toBe(magic.combat);
    });
    expect(state().space.areas).toHaveProperty([area ?? '']);
    await turn(async (ctx, id) => {
      await space.move(ctx, id, row(4, 28, 27, 26, 25, 24, 23));
    });
    expect(hp('bo')).toBe(150);
  });

  it('hail leaves the ground difficult until the next turn', async () => {
    const { cast, state, turn, hp, areas } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 12, y: 4 },
    });
    await cast('ice-storm', { at: 'bo' });
    expect(hp('bo')).toBe(156);
    const [{ terrain }] = Object.values(state().space.areas);
    expect(terrain).toEqual({ difficult: true });
    await turn();
    expect(areas()).toHaveLength(1);
    await turn();
    expect(areas()).toEqual([]);
  });

  it('a door opens anywhere, for two', async () => {
    const { cast, at, hp, turn } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 3, y: 4 },
      cy: { x: 30, y: 4 },
    });
    await cast('dimension-door', { at: { x: 25.5, y: 4.5 }, along: ['bo'] });
    expect(at('ana')).toMatchObject({ x: 25, y: 4 });
    expect(Math.abs(at('bo').x - 25)).toBeLessThanOrEqual(1);
    await turn();
    await turn();
    // Right on cy.
    await cast('dimension-door', { at: 'cy' });
    expect(at('ana')).toMatchObject({ x: 25, y: 4 });
    expect(hp('ana')).toBe(176);
  });

  it('who panics calms down far from the eyes of its caster', async () => {
    const { cast, turn, has, magic } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 12, y: 4 },
    });
    await cast('eyebite', { targets: ['bo'], option: 'panicked' });
    await turn();
    expect(has('bo', 'eyebite')).toBe(true);
    await turn(async (ctx) => {
      ctx.update(({ space }) => {
        space.tokens['bo'].x = 20;
        space.grid.tiles['15,4'] = { solid: true };
      });
      expect(magic.spells).toBe(SPELLS);
    });
    await turn();
    expect(has('bo', 'eyebite')).toBe(true);
    await turn(async (ctx) => {
      ctx.update(({ space }) => {
        for (let y = 0; y < 9; y += 1) {
          space.grid.tiles[`15,${y}`] = { solid: true };
        }
      });
    });
    await turn();
    expect(has('bo', 'eyebite')).toBe(false);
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
const slot = fc.option(fc.integer({ min: 1, max: 9 }));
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
    do: fc.constantFrom(
      ...['shift', 'push', 'teleport', 'dismiss', 'again', 'undo'],
    ),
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

/** Those whose effect is only for who is inside. */
const INSIDE: string[] = LASTING.filter((id) =>
  shapesOf(id).some(
    ({ effect, lasting }) =>
      lasting?.inside || lasting?.binds || (lasting?.typed && !effect),
  ),
);

/** What the rules promise of the areas, after any action. */
function check(state: SpaceState) {
  const { combatants, space } = state;
  for (const { id, source, heldBy, zone, squares, ...area } of Object.values(
    space.areas,
  )) {
    expect(area.entered).toEqual([]);
    // A wall does not stop itself.
    if (!area.terrain.solid && area.closed !== 'box') {
      expect(squares).toEqual(
        squaresIn(state, zone).map(({ x, y }) => `${x},${y}`),
      );
    }
    const inside = Object.keys(space.tokens).filter(
      (one) =>
        !area.spared.includes(one) &&
        isInZone(state, zone, one) &&
        !(isQuellable(area) && isInAntimagic(state, one)),
    );
    expect(area.over).toBe(false);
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
      if (!INSIDE.includes(id) || one === source) continue;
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
            gear: createGear({ weapons: [WEAPONS.club] }),
            wielded: ['club'],
            deathSaves: index % 2 === 0,
            resources: spellSlots([{ progression: 'full', level: 17 }]),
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
              const names = Object.keys(SPELLS[spell].options ?? {});
              const option = names[(to.x * SIDE + to.y) % names.length];
              const request: MapCastRequest & Pick<CastRequest, 'slot'> = {
                ...aimed(spell, point, other, { option }),
                ...(SPELLS[spell].weapons && { weapon: 'club' }),
                ...(option !== undefined && { option }),
                ...(rest.slot && { slot: `spell-slot:${rest.slot}` }),
                materials: true,
                // Never on itself.
                toward: { x: SIDE + 1, y: SIDE + 1 },
              };
              return magic.cast(ctx, id, spell, request);
            }
            case 'ready':
              return magic.ready(ctx, id, spell, {
                ...(SPELLS[spell].weapons && { weapon: 'club' }),
                trigger: 'any',
                materials: true,
              });
            case 'release': {
              const held = readiedOf(ctx.value.combatants[other]);
              if (!held) return null;
              const run = await magic.release(ctx, other, {
                ...aimed(held.spell as SpellId, point, id),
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
            case 'shift': {
              const moved =
                MOVED.find((one) =>
                  Object.hasOwn(ctx.value.space.areas, `${one}:${id}`),
                ) ?? 'moonbeam';
              const turns = SPELLS[moved].lasting?.moves?.turns;
              const to = turns ? { x: point.x + 0.3, y: point.y } : point;
              return magic.move(ctx, id, moved, to);
            }
            case 'again': {
              const { effects } = ctx.value.combatants[id];
              const on = concentrationOf(ctx.value.combatants[id])?.data['on'];
              const used = [on, ...effects.map((one) => one.id)].find(
                (one) => SPELLS[one as SpellId]?.again,
              ) as SpellId | undefined;
              if (!used) return null;
              const { again } = SPELLS[used];
              return magic.again(
                ctx,
                id,
                used,
                aimed(used, point, other, { again }),
              );
            }
            case 'undo': {
              const bound = ctx.value.combatants[other].effects.find(
                (one) => SPELLS[one.id as SpellId]?.undone?.by === 'anyone',
              );
              if (!bound) return null;
              return magic.magic.undo(ctx, id, bound.id, { target: other });
            }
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
              } else {
                const { spell } = next as Action;
                done.add(next.do === 'cast' ? `${spell}` : next.do);
              }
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
    { numRuns: 300 },
  );
  expect(LASTING.filter((spell) => !done.has(spell)).length).toBeLessThan(6);
  for (const one of ['ready', 'released', 'dispel']) {
    expect(done).toContain(one);
  }
  expect(refused).toContain('combat.no-area');
}, 60_000);
