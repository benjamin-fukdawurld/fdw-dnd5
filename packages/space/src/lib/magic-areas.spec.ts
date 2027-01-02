import type { Creature } from '@fdw-dnd5/character';
import {
  Combat,
  concentrate,
  createCombatant,
  endConcentration,
  type Context,
} from '@fdw-dnd5/combat';
import { defineOrders, replay } from '@fdw-kit/pipeline';
import { parseGrid } from '@fdw-tgk/grid';
import {
  Space,
  areaIn,
  areasAt,
  coverFrom,
  createBattlefield,
  isInAntimagic,
  squaresIn,
  viewOf,
  type AreaDefinition,
  type AreaInput,
  type SpaceState,
  type SweepMoment,
  type Zone,
} from '../index.js';

/**
 * What the mightiest spells leave on a map: cages, a place without magic,
 * waves, what acts as it ends, and a gravity upside down.
 */

type Ctx = Context<SpaceState>;
type Setup = Partial<Pick<Creature, 'size'>> & { riding?: string };
const { act } = defineOrders(['act']);

/** The creatures play in alphabetical order; the dice give 10 at most. */
async function scene(
  drawing: string,
  {
    ceiling,
    setups = {},
  }: {
    ceiling?: number;
    setups?: Record<string, Setup>;
  } = {},
) {
  const { grid, marks } = parseGrid(drawing, { '#': { solid: true } });
  const ids = Object.keys({ ...marks, ...setups }).sort();
  const combat = new Combat<SpaceState>((faces) => Math.min(10, faces));
  const space = new Space(combat);
  let { state } = await space.begin(
    ids.map((id) => {
      const { riding, size } = setups[id] ?? {};
      return createCombatant({
        creature: {
          id,
          ...(size && { size }),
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
        hitPoints: 90,
        ...(riding && { riding: { mount: riding, controlled: false } }),
      });
    }),
    createBattlefield({
      grid,
      ...(ceiling !== undefined && { ceiling }),
      tokens: Object.fromEntries(
        ids.map((id) => [id, marks[setups[id]?.riding ?? id][0]]),
      ),
    }),
  );
  return {
    combat,
    space,
    state: () => state,
    at: (id: string) => state.space.tokens[id],
    hp: (id: string) => state.combatants[id].hitPoints.current,
    turn: async (fn: (ctx: Ctx) => unknown = () => null) => {
      combat.turn.actions.use({
        source: 'test',
        order: act,
        middleware: async (ctx) => {
          await fn(ctx);
          await ctx.next();
        },
      });
      const run = await combat.turn
        .run({ ...state, events: [] })
        .catch((error: Error) => {
          while (error.cause instanceof Error) error = error.cause;
          throw error;
        })
        .finally(() => combat.turn.removeBySource('test'));
      if (run.status === 'failure') throw new Error(run.reason.code);
      expect(replay({ ...state, events: [] }, run.journal)).toEqual(run.value);
      state = run.value;
    },
  };
}
const at = (x: number, y = 0) => ({ x, y });
const row = (...xs: number[]) => xs.map((x) => at(x));
const ball = (x: number, radius: number, y = 0.5): Zone => ({
  shape: 'sphere',
  origin: { x, y },
  radius,
});
/** A cube of 10 feet, whose first square is the one given. */
const cube = (x: number, y = 0): Zone => ({
  shape: 'cube',
  size: 10,
  origin: { x, y: y + 1 },
  direction: { x: 1, y: 0 },
});
const wave = (x: number, more: Partial<AreaInput> = {}): AreaInput => ({
  id: 'wave',
  source: 'A',
  zone: {
    shape: 'line',
    origin: { x: x + 0.5, y: 0 },
    direction: { x: 0, y: 1 },
    length: 60,
    width: 5,
    height: 10,
  },
  ...more,
});
/** What acts on everyone at once, written down. */
function watcher(
  space: Space<SpaceState>,
  id: string,
  sweeps: SweepMoment[],
  sweep: AreaDefinition['sweep'] = () => undefined,
) {
  const log: string[] = [];
  space.areas.register({
    id,
    on: [],
    affect: () => undefined,
    sweeps,
    sweep: async (ctx, area, moment, combat) => {
      log.push(`${moment} ${area.turns} ${area.inside.join()}`);
      await sweep(ctx, area, moment, combat);
    },
  });
  return log;
}

describe('a closed area', () => {
  const OPEN = '.........\n.........';

  it('stops who walks, in and out, but not inside', async () => {
    const { space, turn, state } = await scene(
      'A..b.....\n.........\n.........',
    );
    await turn(async (ctx) => {
      space.areas.add(ctx, { id: 'cage', zone: cube(3), closed: 'cage' });
      const into = await space.move(ctx, 'A', row(1, 2, 3));
      expect(into.refusal).not.toBeNull();
      // One sees, and shoots, between the bars.
      expect(viewOf(ctx.value, 'A', 'b')).toBe('clear');
      expect(coverFrom(ctx.value, 'A', 'b')).toBeNull();
    });
    await turn(async (ctx) => {
      expect((await space.move(ctx, 'b', row(4))).refusal).toBeNull();
      expect((await space.move(ctx, 'b', row(5))).refusal).not.toBeNull();
    });
    expect(state().space.tokens['b'].x).toBe(4);
  });

  it('lets nothing through once it is a box', async () => {
    const { space, turn } = await scene(
      OPEN.replace('.', 'A').replace('...', '..b'),
    );
    await turn((ctx) => {
      const fog = space.areas.add(ctx, { id: 'fog', zone: ball(1, 30) });
      const before = areaIn(ctx.value, fog).squares.length;
      const key = space.areas.add(ctx, {
        ...{ id: 'box', zone: cube(3), closed: 'box' as const },
      });
      expect(coverFrom(ctx.value, 'A', 'b')).toBe('total');
      expect(viewOf(ctx.value, 'A', 'b')).toBe('clear');
      expect(areaIn(ctx.value, fog).squares).toHaveLength(before - 4);
      const around = { shape: 'emanation' as const, from: 'b', distance: 30 };
      expect(squaresIn(ctx.value, around)).toHaveLength(4);
      space.areas.end(ctx, key);
      expect(areaIn(ctx.value, fog).squares).toHaveLength(before);
    });
  });

  it('pushes out who is right across its border', async () => {
    const {
      space,
      turn,
      at: where,
    } = await scene('A........\n.........\n...B.....\n.........\n.........', {
      setups: { B: { size: 'large' } },
    });
    await turn((ctx) => {
      const key = space.areas.add(ctx, {
        ...{ id: 'box', zone: cube(4, 2), closed: 'box' as const },
      });
      expect(space.expel(ctx, key)).toEqual(['B']);
      expect(space.expel(ctx, key)).toEqual([]);
    });
    expect(where('B')).not.toMatchObject({ x: 3, y: 2 });
  });

  it('leaves there who has nowhere else to go', async () => {
    const {
      space,
      turn,
      at: where,
    } = await scene('AB.C\nD..E', {
      setups: { B: { size: 'large' } },
      ceiling: 5,
    });
    await turn((ctx) => {
      const zone = { ...cube(2), size: 5 } as Zone;
      const key = space.areas.add(ctx, { id: 'box', zone, closed: 'box' });
      space.expel(ctx, key);
    });
    expect(where('B')).toMatchObject({ x: 1, y: 0 });
  });

  it('may hold who teleports, on a failed saving throw', async () => {
    const { space, turn } = await scene('b........A\n..........');
    await turn(async (ctx) => {
      const escape = { ability: 'charisma' as const, difficulty: 11 };
      const key = space.areas.add(ctx, { id: 'cage', zone: cube(0), escape });
      // Inside, nothing holds it.
      const near = await space.teleport(ctx, 'b', at(1));
      expect(near).toMatchObject({ value: { x: 1 } });
      const held = await space.teleport(ctx, 'b', at(5));
      expect(held).toMatchObject({ value: { x: 1 } });
      space.areas.end(ctx, key);
      const easy = { ...escape, difficulty: 10 };
      space.areas.add(ctx, { id: 'cage', zone: cube(0), escape: easy });
      const free = await space.teleport(ctx, 'b', at(5));
      expect(free).toMatchObject({ value: { x: 5 } });
      // Coming in takes nothing.
      const back = await space.teleport(ctx, 'b', at(1));
      expect(back).toMatchObject({ value: { x: 1 } });
    });
  });
});

describe('a place without magic', () => {
  it('holds off the other magical areas, on who is in it', async () => {
    const { space, turn, state } = await scene('A..b.....');
    const inside = (key: string) => areaIn(state(), key).inside;
    await turn((ctx) => {
      const fast = { modifiers: { speed: 10 } };
      const zone = ball(4, 30);
      space.areas.add(ctx, { id: 'wind', zone, level: 2, effect: fast });
      space.areas.add(ctx, { id: 'prism', zone, level: 9, steady: true });
      space.areas.add(ctx, { id: 'mud', zone });
    });
    expect(inside('wind')).toEqual(['A', 'b']);
    await turn((ctx) => {
      space.areas.add(ctx, {
        ...{ id: 'field', source: 'A', level: 8, quells: true },
        zone: { shape: 'emanation', from: 'A', distance: 5 },
      });
      expect([isInAntimagic(ctx.value, 'A')]).toEqual([true]);
      expect(isInAntimagic(ctx.value, 'b')).toBe(false);
      const ids = areasAt(ctx.value.space, at(1)).map(({ id }) => id);
      expect(ids.sort()).toEqual(['field', 'mud', 'prism']);
    });
    expect([inside('wind'), inside('mud')]).toEqual([['b'], ['A', 'b']]);
    expect(inside('prism')).toEqual(['A', 'b']);
    expect(state().combatants['A'].effects).toEqual([]);
    await turn((ctx) => space.areas.end(ctx, 'field:A'));
    expect(inside('wind')).toEqual(['A', 'b']);
  });
});

describe('an area that acts on everyone at once', () => {
  it('counts the turns of who made it', async () => {
    const { space, turn } = await scene('A..b');
    const log = watcher(space, 'storm', ['source-start', 'source-end']);
    await turn((ctx) =>
      space.areas.add(ctx, { id: 'storm', source: 'A', zone: ball(2, 30) }),
    );
    for (let turns = 0; turns < 3; turns += 1) await turn();
    expect(log).toEqual([
      ...['source-end 0 A,b', 'source-start 1 A,b', 'source-end 1 A,b'],
    ]);
  });

  it('acts as it ends, whatever ends it, and only once', async () => {
    const { space, combat, turn, state, hp } = await scene('A..b');
    const log = watcher(space, 'bead', ['ended'], async (ctx, area) => {
      // It is already gone.
      expect(ctx.value.space.areas).not.toHaveProperty([area.key]);
      const parts = [{ dice: '20', type: 'fire' as const }];
      await combat.damage(ctx, { target: 'b', parts });
    });
    const add = (ctx: Ctx, more: Partial<AreaInput> = {}) =>
      space.areas.add(ctx, {
        ...{ id: 'bead', source: 'A', zone: ball(2, 30), ...more },
      });
    await turn(async (ctx) => {
      const key = add(ctx);
      space.areas.end(ctx, key);
      space.areas.end(ctx, key);
      await space.areas.settle(ctx);
      add(ctx, { until: { id: 'A', round: 1, phase: 'end' } });
    });
    expect([hp('b'), log.length]).toEqual([50, 2]);
    // By a wound, which ends the concentration.
    await turn(async (ctx) => {
      concentrate(combat, ctx, 'A', { on: 'bead' });
      add(ctx, { heldBy: 'A' });
      const parts = [{ dice: '40', type: 'cold' as const }];
      await combat.damage(ctx, { target: 'A', parts });
      expect(log).toHaveLength(3);
    });
    await turn(async (ctx) => {
      concentrate(combat, ctx, 'A', { on: 'bead' });
      add(ctx, { heldBy: 'A' });
      endConcentration(combat, ctx, 'A');
      expect(log).toHaveLength(3);
    });
    expect([log.length, state().space.areas]).toEqual([4, {}]);
  });

  it('may end while it acts on the others', async () => {
    const { space, turn } = await scene('A..b');
    const log = watcher(space, 'storm', ['source-start'], (ctx) => {
      for (const key of Object.keys(ctx.value.space.areas)) {
        space.areas.end(ctx, key);
      }
    });
    await turn((ctx) => {
      for (const x of [1, 2]) {
        space.areas.add(ctx, { id: 'storm', source: 'A', zone: ball(x, 30) });
      }
    });
    await turn();
    await turn();
    expect(log).toHaveLength(1);
  });

  it('takes away those that are part of it', async () => {
    const { space, turn, state } = await scene('A..b');
    await turn((ctx) => {
      const partOf = space.areas.add(ctx, { id: 'wall', zone: ball(2, 5) });
      space.areas.add(ctx, { id: 'glare', zone: ball(2, 20), partOf });
      space.areas.end(ctx, partOf);
    });
    expect(state().space.areas).toEqual({});
  });

  it('changes as it lasts, for those inside too', async () => {
    const { space, turn, state } = await scene('A..b');
    await turn((ctx) => {
      const zone = ball(2, 30);
      const key = space.areas.add(ctx, { id: 'gale', zone });
      const until = { seconds: 6 };
      const effect = { modifiers: { speed: -10 } };
      const terrain = { difficult: true };
      space.areas.change(ctx, key, { until, effect, terrain, light: 'dim' });
      space.areas.meet(ctx, key, ['A', 'A']);
      expect(areaIn(ctx.value, key)).toMatchObject({
        ...{ terrain, light: 'dim', met: ['A'] },
        until: { id: 'A', round: 2 },
      });
      const solid = { terrain: { solid: true } };
      expect(() => space.areas.change(ctx, key, solid)).toThrow('wall');
      const wall = space.areas.add(ctx, { ...wave(3), ...solid });
      space.areas.change(ctx, wall, { light: 'dim' });
      space.areas.end(ctx, wall);
    });
    expect(state().combatants['b'].effects).toMatchObject([{ id: 'gale' }]);
    await turn();
    await turn();
    expect(state().combatants['b'].effects).toEqual([]);
  });
});

describe('a wave', () => {
  const SEA = 'A..b..........\n....c.........';

  it('goes straight ahead, carries, and sinks', async () => {
    const { space, turn, at: where, state } = await scene(SEA);
    const height = () => {
      const { zone } = areaIn(state(), 'wave:A');
      return zone.shape === 'line' ? zone.height : null;
    };
    await turn((ctx) =>
      space.areas.add(ctx, wave(3, { drifts: 10, carries: true, sinks: 5 })),
    );
    expect(height()).toBe(10);
    await turn();
    await turn();
    await turn();
    expect([where('b').x, height()]).toEqual([5, 5]);
    await turn();
    await turn();
    await turn();
    expect(state().space.areas).toEqual({});
    expect(where('b').x).toBe(7);
  });

  it('leaves who has no room, and a mount takes its rider', async () => {
    const {
      space,
      turn,
      at: where,
    } = await scene('..M.#.A\n....#..', {
      setups: { M: { size: 'large' }, R: { riding: 'M' } },
    });
    await turn((ctx) =>
      space.areas.add(ctx, wave(2, { drifts: 5, carries: true, source: 'A' })),
    );
    await turn();
    await turn();
    await turn();
    expect(where('R')).toMatchObject({ x: where('M').x });
  });

  it('comes back toward who is behind it', async () => {
    const { space, turn, state } = await scene('....b....A');
    await turn((ctx) => space.areas.add(ctx, wave(6, { drifts: 5 })));
    await turn();
    await turn();
    const { zone } = areaIn(state(), 'wave:A');
    expect(zone).toMatchObject({ origin: { x: 5.5 } });
    await turn((ctx) =>
      // Nothing to lower: it is no wave.
      space.areas.add(ctx, {
        ...{ id: 'fog', source: 'A', zone: ball(2, 5), sinks: 5 },
      }),
    );
    await turn();
    await turn();
    expect(state().space.areas).toHaveProperty(['fog:A']);
  });

  it('is as high as it is wide, when nothing says so', async () => {
    const { space, turn, state } = await scene(SEA);
    await turn((ctx) =>
      space.areas.add(ctx, {
        ...{ id: 'wave', source: 'A', sinks: 2 },
        zone: { ...wave(3).zone, height: undefined } as Zone,
      }),
    );
    for (let turns = 0; turns < 3; turns += 1) await turn();
    expect(areaIn(state(), 'wave:A').zone).toMatchObject({ height: 3 });
  });
});

describe('who falls upward', () => {
  it('stays at the top, or strikes the ceiling', async () => {
    const { space, turn, at: where, hp } = await scene('A..b');
    await turn(async (ctx) => {
      await space.rise(ctx, 'b', 42);
      // Already there.
      await space.rise(ctx, 'b', 20);
    });
    expect([where('b').elevation, hp('b')]).toEqual([35, 90]);
    const low = await scene('A..b', { ceiling: 30 });
    await low.turn((ctx) => low.space.rise(ctx, 'b', 100));
    expect([low.at('b').elevation, low.hp('b')]).toEqual([25, 78]);
  });

  it('is lifted in the middle of a walk', async () => {
    const { space, turn, at: where } = await scene('A....b');
    space.areas.register({
      id: 'lift',
      on: ['enter'],
      affect: async (ctx, _area, id) => {
        await space.rise(ctx, id, 50);
      },
    });
    await turn(async (ctx) => {
      space.areas.add(ctx, {
        id: 'lift',
        zone: {
          shape: 'cylinder',
          ...{ origin: { x: 2.5, y: 0.5 }, radius: 2, height: 60 },
        },
      });
      const moved = await space.move(ctx, 'A', row(1, 2, 3, 4));
      expect(moved.refusal).toMatchObject({ code: 'combat.blocked' });
    });
    expect(where('A')).toMatchObject({ x: 2, elevation: 45 });
  });
});
