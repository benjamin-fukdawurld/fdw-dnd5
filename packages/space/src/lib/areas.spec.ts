import type { Creature } from '@fdw-dnd5/character';
import {
  Combat,
  concentrate,
  concentrationOf,
  createCombatant,
  currentSpeed,
  endConcentration,
  takeDamage,
  type Context,
} from '@fdw-dnd5/combat';
import { hasCondition } from '@fdw-dnd5/effects';
import { defineOrders, replay } from '@fdw-kit/pipeline';
import { parseGrid } from '@fdw-tgk/grid';
import {
  Space,
  areaIn,
  areasAt,
  createBattlefield,
  creaturesIn,
  distanceToPoint,
  findRoute,
  harassersOf,
  isInZone,
  lightAt,
  lineOfAttack,
  originFor,
  sees,
  squaresIn,
  viewOf,
  type AreaDefinition,
  type AreaInput,
  type SpaceState,
  type Terrain,
  type Zone,
} from '../index.js';

/** The areas that last on the map: who is in, when they act, how they end. */

type Ctx = Context<SpaceState>;
type Setup = Partial<Pick<Creature, 'size' | 'senses'>> & {
  elevation?: number;
  riding?: string;
};

const LEGEND: Record<string, Terrain> = { '#': { solid: true } };
const { act } = defineOrders(['act']);

/** The creatures play in alphabetical order; capital letters are allies. */
async function scene(
  drawing: string,
  setups: Record<string, Setup> = {},
  ambient: 'bright' | 'dark' = 'bright',
) {
  const { grid, marks } = parseGrid(drawing, LEGEND);
  const ids = Object.keys({ ...marks, ...setups }).sort();
  const combat = new Combat<SpaceState>((faces) => Math.min(10, faces));
  const space = new Space(combat);
  const combatants = ids.map((id) => {
    const { riding, size, senses } = setups[id] ?? {};
    return createCombatant({
      creature: {
        id,
        ...(size && { size }),
        ...(senses && { senses }),
        abilities: {
          strength: 16,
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
      hitPoints: 40,
      ...(riding && { riding: { mount: riding, controlled: false } }),
    });
  });
  const tokens = Object.fromEntries(
    ids.map((id) => {
      const { riding, elevation = 0 } = setups[id] ?? {};
      const side = id === id.toUpperCase() ? 'heroes' : 'foes';
      return [id, { ...marks[riding ?? id][0], side, elevation }];
    }),
  );
  let { state } = await space.begin(
    combatants,
    createBattlefield({ grid, tokens, ambient }),
  );

  const log: string[] = [];
  return {
    space,
    combat,
    log,
    state: () => state,
    /** Writes down who an area acts on, then does the rest. */
    watch: (
      definition: Omit<AreaDefinition, 'affect'> &
        Partial<Pick<AreaDefinition, 'affect'>>,
    ) =>
      space.areas.register({
        ...definition,
        affect: async (ctx, area, id, fight) => {
          log.push(`${area.key} ${id}`);
          await definition.affect?.(ctx, area, id, fight);
        },
      }),
    /** Plays the current turn. */
    turn: async (fn: (ctx: Ctx) => unknown = () => null) => {
      combat.turn.actions.use({
        source: 'test',
        order: act,
        middleware: async (ctx) => {
          await fn(ctx);
          await ctx.next();
        },
      });
      const run = await combat.turn.run({ ...state, events: [] });
      combat.turn.removeBySource('test');
      if (run.status === 'failure') throw new Error(run.reason.code);
      expect(replay({ ...state, events: [] }, run.journal)).toEqual(run.value);
      state = run.value;
    },
  };
}

const at = (x: number, y = 0, elevation = 0) => ({ x, y, elevation });
/** One square wide, from the floor up. */
const square = (x: number, y = 0): Zone => ({
  shape: 'cylinder',
  origin: { x: x + 0.5, y: y + 0.5 },
  radius: 2,
  height: 20,
});
const ball = (x: number, radius: number, y = 0.5): Zone => ({
  shape: 'sphere',
  origin: { x, y },
  radius,
});

describe('who is in an area', () => {
  it('counts who comes in, and only that', async () => {
    const { space, watch, turn, log, state } = await scene('A.....b');
    watch({ id: 'fire', on: ['enter'] });
    await turn(async (ctx) => {
      expect(space.areas.add(ctx, { id: 'fire', zone: square(0) })).toBe(
        'fire',
      );
      space.areas.add(ctx, { id: 'fire', zone: ball(3, 6), source: 'b' });
      expect(log).toEqual([]);
      await space.move(ctx, 'A', [at(1), at(2), at(3), at(4), at(3)]);
    });
    expect(log).toEqual(['fire:b A', 'fire:b A']);
    expect(areaIn(state(), 'fire:b')).toMatchObject({
      inside: ['A'],
      entered: [],
      squares: ['2,0', '3,0'],
    });
    expect(areasAt(state().space, at(3))).toHaveLength(1);
    expect(() => areaIn(state(), 'ice')).toThrow('No area "ice"');
  });

  it('limits how often it acts in a turn', async () => {
    const { space, watch, turn, log } = await scene('A.b');
    watch({ id: 'each', on: ['enter', 'end'] });
    watch({ id: 'entry', on: ['enter', 'end'], limit: 'entry' });
    watch({ id: 'turn', on: ['enter', 'end'], limit: 'turn' });
    const inAndOut = [at(1), at(0), at(1)];
    await turn(async (ctx) => {
      for (const id of ['each', 'entry', 'turn']) {
        space.areas.add(ctx, { id, zone: square(1) });
      }
      await space.move(ctx, 'A', inAndOut);
    });
    const count = (id: string) => log.filter((line) => line === id).length;
    expect(['each A', 'entry A', 'turn A'].map(count)).toEqual([3, 2, 1]);
    await turn();
    await turn();
    expect(['each A', 'entry A', 'turn A'].map(count)).toEqual([4, 3, 2]);
  });

  it('acts at the start of a turn, and beside it at the end', async () => {
    const { space, watch, turn, log } = await scene('Ab.c');
    watch({ id: 'heat', on: ['start', 'end'] });
    await turn((ctx) =>
      space.areas.add(ctx, {
        id: 'heat',
        zone: square(1),
        beside: ball(3, 6),
        spared: ['A'],
      }),
    );
    expect(log).toEqual([]);
    await turn();
    expect(log).toEqual(['heat b', 'heat b']);
    await turn();
    expect(log).toEqual(['heat b', 'heat b', 'heat c']);
  });

  it('spares some, and does nothing to the dead', async () => {
    const { space, combat, watch, turn, log, state } = await scene('A.bC');
    watch({ id: 'fire', on: ['enter', 'end'] });
    await turn(async (ctx) => {
      combat.change(ctx, 'b', (value) => takeDamage(value, 99));
      const zone: Zone = { shape: 'emanation', from: 'A', distance: 5 };
      space.areas.add(ctx, { id: 'fire', zone, spared: ['C'] });
      await space.move(ctx, 'A', [at(1)]);
    });
    expect(log).toEqual([]);
    expect(areaIn(state(), 'fire').inside).toEqual(['b']);
  });

  it('is not in what is flat on the ground when it flies', async () => {
    const { space, turn, state } = await scene('Ab', {
      b: { elevation: 5 },
    });
    await turn((ctx) => {
      const origin = { x: 1, y: 0.5 };
      space.areas.add(ctx, {
        id: 'grease',
        zone: { shape: 'square', size: 10, origin },
      });
    });
    expect(areaIn(state(), 'grease')).toMatchObject({
      inside: ['A'],
      squares: ['0,0', '1,0'],
    });
  });

  it('registers a name once', async () => {
    const { watch } = await scene('A');
    watch({ id: 'fire', on: [] });
    expect(() => watch({ id: 'fire', on: [] })).toThrow('already registered');
  });
});

describe('what a creature has inside', () => {
  const slow: Omit<AreaInput, 'zone'> = {
    id: 'slow',
    source: 'A',
    effect: { modifiers: { halvesSpeed: true } },
  };
  const speed = (state: SpaceState, id: string) =>
    currentSpeed(state.combatants[id]);

  it('ends when it goes out of the last one', async () => {
    const { space, turn, state } = await scene('A...b');
    await turn(async (ctx) => {
      space.areas.add(ctx, { ...slow, zone: ball(2.5, 6) });
      expect(space.areas.add(ctx, { ...slow, zone: ball(3.5, 6) })).toBe(
        'slow:A:2',
      );
      expect(speed(ctx.value, 'A')).toBe(30);
      await space.move(ctx, 'A', [at(1)]);
      expect(speed(ctx.value, 'A')).toBe(15);
      await space.move(ctx, 'A', [at(2)]);
      // The way out is as slow as the area.
      const { refusal } = await space.move(ctx, 'A', [at(3), at(2)]);
      expect(refusal?.code).toBe('combat.no-movement');
      space.put(ctx, 'A', at(0));
      expect(speed(ctx.value, 'A')).toBe(30);
    });
    expect(state().combatants['A'].effects).toEqual([]);
  });

  it('ends with the area', async () => {
    const { space, turn } = await scene('Ab');
    await turn((ctx) => {
      const key = space.areas.add(ctx, { ...slow, zone: ball(1, 10) });
      expect([speed(ctx.value, 'A'), speed(ctx.value, 'b')]).toEqual([15, 15]);
      space.areas.end(ctx, key);
      expect([speed(ctx.value, 'A'), speed(ctx.value, 'b')]).toEqual([30, 30]);
    });
  });
});

describe('how it ends', () => {
  it('lasts for its time', async () => {
    const { space, turn, state } = await scene('Ab');
    const keys = () => Object.keys(state().space.areas);
    await turn((ctx) => {
      const zone = square(0);
      space.areas.add(ctx, { id: 'minute', zone, until: { seconds: 12 } });
      const until = { id: 'A', round: 2, phase: 'end' } as const;
      space.areas.add(ctx, { id: 'turn', zone, until });
    });
    await turn();
    expect(keys()).toEqual(['minute', 'turn']);
    await turn();
    expect(keys()).toEqual(['minute']);
    await turn();
    await turn();
    expect(keys()).toEqual([]);
  });

  it('ends with the concentration, and the other way around', async () => {
    const { space, combat, turn, state } = await scene('Ab');
    const held: AreaInput = {
      id: 'fog',
      zone: ball(1, 10),
      source: 'A',
      heldBy: 'A',
      effect: { conditions: ['deafened'] },
    };
    await turn((ctx) => {
      concentrate(combat, ctx, 'A', { on: 'fog' });
      space.areas.add(ctx, held);
      space.areas.add(ctx, { id: 'mud', zone: ball(1, 10) });
      expect(hasCondition(ctx.value.combatants['b'], 'deafened')).toBe(true);
      endConcentration(combat, ctx, 'A');
      expect(Object.keys(ctx.value.space.areas)).toEqual(['mud']);
      expect(hasCondition(ctx.value.combatants['b'], 'deafened')).toBe(false);

      concentrate(combat, ctx, 'A', { on: 'fog' });
      space.areas.end(ctx, space.areas.add(ctx, held));
      expect(concentrationOf(ctx.value.combatants['A'])).toBeUndefined();
    });
    expect(Object.keys(state().space.areas)).toEqual(['mud']);
  });

  it('may end while it acts', async () => {
    const { space, combat, watch, turn, log } = await scene('A.b');
    watch({
      id: 'trap',
      on: ['enter', 'end'],
      affect: (ctx, { key }) => space.areas.end(ctx, key),
    });
    watch({
      id: 'burst',
      on: ['end'],
      affect: (ctx) => {
        for (const key of Object.keys(ctx.value.space.areas)) {
          space.areas.end(ctx, key);
        }
      },
    });
    await turn(async (ctx) => {
      space.areas.add(ctx, { id: 'trap', zone: square(1) });
      await space.move(ctx, 'A', [at(1)]);
      space.areas.add(ctx, { id: 'burst', zone: square(1) });
      space.areas.add(ctx, { id: 'trap', zone: square(1) });
    });
    expect(log).toEqual(['trap A', 'burst A']);
    expect(combat.placement).not.toBeNull();
  });
});

describe('an area that moves', () => {
  it('comes into the spaces it goes through', async () => {
    const { space, watch, turn, log, state } = await scene('A.b.c.');
    watch({ id: 'beam', on: ['enter'], limit: 'turn' });
    await turn(async (ctx) => {
      const key = space.areas.add(ctx, { id: 'beam', zone: square(0) });
      await space.areas.move(ctx, key, square(4));
      await space.areas.move(ctx, key, square(3));
      // On the spot, as when it turns.
      await space.areas.move(ctx, key, square(3));
    });
    expect(log).toEqual(['beam b', 'beam c']);
    expect(areaIn(state(), 'beam')).toMatchObject({
      squares: ['3,0'],
      inside: [],
    });
  });

  it('goes with its creature', async () => {
    const { space, watch, turn, log, state } = await scene('A...b');
    watch({ id: 'aura', on: ['enter'] });
    await turn(async (ctx) => {
      const zone: Zone = { shape: 'emanation', from: 'A', distance: 10 };
      const key = space.areas.add(ctx, { id: 'aura', zone });
      await space.move(ctx, 'A', [at(1)]);
      expect(log).toEqual([]);
      await space.move(ctx, 'A', [at(2)]);
      await expect(space.areas.move(ctx, key, square(0))).rejects.toThrow(
        '"aura" moves with its creature',
      );
    });
    expect(log).toEqual(['aura b']);
    expect(areaIn(state(), 'aura').squares).toEqual(
      [0, 1, 2, 3, 4].map((x) => `${x},0`),
    );
  });
});

describe('moving through an area', () => {
  const prone: Omit<AreaDefinition, 'id'> = {
    on: ['enter'],
    affect: async (ctx, _area, id, combat) => {
      await combat.knockProne(ctx, id);
    },
  };

  it('stops who falls prone on the way, not at the end', async () => {
    const { space, watch, turn } = await scene('A...b');
    watch({ id: 'ice', ...prone });
    await turn(async (ctx) => {
      space.areas.add(ctx, { id: 'ice', zone: square(1) });
      expect(await space.move(ctx, 'A', [at(1), at(2)])).toMatchObject({
        path: [at(1)],
        refusal: { code: 'combat.prone' },
      });
      // It crawls out, and back in.
      const { refusal } = await space.move(ctx, 'A', [at(2), at(1)]);
      expect(refusal).toBeNull();
    });
  });

  it('stops who is moved elsewhere', async () => {
    const { space, watch, turn } = await scene('A....');
    watch({
      id: 'wind',
      on: ['enter'],
      affect: async (ctx, _area, id, combat) => {
        await combat.push(ctx, id, { x: 9, y: 0.5 }, 10);
      },
    });
    await turn(async (ctx) => {
      space.areas.add(ctx, { id: 'wind', zone: square(2) });
      const moved = await space.move(ctx, 'A', [at(1), at(2), at(3)]);
      expect(moved.refusal?.code).toBe('combat.blocked');
      expect(ctx.value.space.tokens['A'].x).toBe(0);
    });
  });

  it('slows down, unless it flies', async () => {
    const { space, turn } = await scene('A..');
    await turn((ctx) => {
      const terrain = { difficult: true };
      space.areas.add(ctx, { id: 'mud', zone: square(1), terrain });
      expect(findRoute(ctx.value, 'A', at(2))?.feet).toBe(15);
    });
  });

  it('goes through it when pushed, jumping or falling', async () => {
    const { space, combat, watch, turn, log } = await scene('A.....b...', {
      b: { elevation: 20 },
    });
    watch({ id: 'fire', on: ['enter'] });
    watch({ id: 'spikes', on: ['enter'] });
    await turn(async (ctx) => {
      const origin = { x: 1.5, y: 0.5 };
      space.areas.add(ctx, { id: 'fire', zone: square(1) });
      space.areas.add(ctx, {
        id: 'spikes',
        zone: { shape: 'square', size: 5, origin },
      });
      await combat.push(ctx, 'A', { x: -1, y: 0.5 }, 10);
      expect(log.splice(0)).toEqual(['fire A', 'spikes A']);
      // Over the spikes, through the fire.
      await space.move(ctx, 'A', [at(3), at(2)]);
      const jumped = await space.jump(ctx, 'A', at(0), { running: true });
      expect(jumped.refusal).toBeNull();
      expect(log.splice(0)).toEqual(['fire A']);
      await space.teleport(ctx, 'A', at(3));
      expect(log).toEqual([]);
      space.areas.add(ctx, {
        id: 'spikes',
        zone: { shape: 'square', size: 5, origin: { x: 6.5, y: 0.5 } },
      });
      await space.fall(ctx, 'b');
      expect(log).toEqual(['spikes:2 b']);
    });
  });

  it('brings the rider in with the mount', async () => {
    const { space, watch, turn, log } = await scene('h..\n...', {
      h: { size: 'large' },
      a: { riding: 'h' },
    });
    watch({ id: 'fire', on: ['enter'] });
    await turn();
    await turn(async (ctx) => {
      space.areas.add(ctx, { id: 'fire', zone: square(2) });
      await space.move(ctx, 'h', [at(1)]);
    });
    expect(log.sort()).toEqual(['fire a', 'fire h']);
  });
});

describe('what it does to the sight', () => {
  const senses = { darkvision: 60 };
  const views = (state: SpaceState, seer: string, ...targets: string[]) =>
    targets.map((target) => viewOf(state, seer, target));

  it('hides both ways in a fog, and dims in a light one', async () => {
    const { space, turn } = await scene('A.b.C');
    await turn((ctx) => {
      const key = space.areas.add(ctx, {
        id: 'fog',
        zone: square(2),
        terrain: { obscured: 'heavily' },
      });
      expect(views(ctx.value, 'A', 'b', 'C')).toEqual([null, null]);
      expect(views(ctx.value, 'b', 'A')).toEqual([null]);
      space.areas.end(ctx, key);
      space.areas.add(ctx, {
        id: 'mist',
        zone: square(2),
        terrain: { obscured: 'lightly' },
      });
      expect(views(ctx.value, 'A', 'b', 'C')).toEqual(['dim', 'clear']);
    });
  });

  it('makes a darkness that only the truest eyes pierce', async () => {
    const { space, turn } = await scene('A.b.C.d', {
      A: { senses },
      C: { senses: { truesight: 60 } },
      d: { senses: { blindsight: 10 } },
    });
    await turn((ctx) => {
      ctx.update((draft) => {
        draft.space.lights['torch'] = { at: 'b', bright: 20, dim: 20 };
        draft.space.ambient = 'dark';
      });
      expect(lightAt(ctx.value, at(2))).toBe('bright');
      expect(views(ctx.value, 'A', 'b')).toEqual(['clear']);
      space.areas.add(ctx, { id: 'darkness', zone: square(2), dark: true });
      expect([1, 2, 3].map((x) => lightAt(ctx.value, at(x)))).toEqual(
        Array(3).fill('dark'),
      );
      expect(views(ctx.value, 'A', 'b', 'C')).toEqual([null, null]);
      expect(views(ctx.value, 'C', 'A', 'b')).toEqual(['clear', 'clear']);
      expect(views(ctx.value, 'd', 'C', 'b')).toEqual(['clear', null]);
      expect(sees(ctx.value, 'C', 'b')).toBe(true);
    });
  });

  it('lights its squares, and dimly around', async () => {
    const { space, turn } = await scene('A.........', {}, 'dark');
    await turn((ctx) => {
      const zone = ball(2, 10);
      space.areas.add(ctx, { id: 'sun', zone, light: 'bright', glow: 10 });
      expect([0, 3, 4, 5, 6].map((x) => lightAt(ctx.value, at(x)))).toEqual([
        'bright',
        'bright',
        'dim',
        'dim',
        'dark',
      ]);
      const cube: Zone = {
        shape: 'cube',
        size: 5,
        origin: { x: 0, y: 0.5 },
        direction: { x: 1, y: 0 },
      };
      expect(() =>
        space.areas.add(ctx, { id: 'sun', zone: cube, glow: 5 }),
      ).toThrow('Only a sphere');
    });
  });

  it('ends the weaker magic of light or darkness it meets', async () => {
    const { space, combat, turn } = await scene('A............');
    const light = { id: 'light', light: 'bright', glow: 10 } as const;
    const dark = { id: 'dark', dark: true, source: 'A', heldBy: 'A' };
    await turn(async (ctx) => {
      const left = () => Object.keys(ctx.value.space.areas);
      // Too strong, or no magic at all.
      space.areas.add(ctx, { ...light, zone: ball(2, 5), level: 3 });
      space.areas.add(ctx, { ...light, zone: ball(2, 5) });
      concentrate(combat, ctx, 'A', { on: 'dark' });
      const key = space.areas.add(ctx, {
        ...dark,
        zone: ball(10, 5),
        level: 2,
        dispels: 2,
      });
      space.areas.add(ctx, { ...light, zone: ball(5, 5), level: 2 });
      expect(left()).toEqual(['light', 'light:2', 'dark:A', 'light:3']);
      // Its dim light is enough.
      await space.areas.move(ctx, key, ball(8, 5));
      expect(left()).toEqual(['light', 'light:2', 'dark:A']);
      const sun = { ...light, zone: ball(7, 5), level: 3, dispels: 3 };
      space.areas.add(ctx, sun);
      expect(left()).toEqual(['light', 'light:2', 'light:3']);
      expect(concentrationOf(ctx.value.combatants['A'])).toBeUndefined();
    });
  });
});

describe('the shape of a wall, and where it starts', () => {
  it('has a height', async () => {
    const { state } = await scene('A.b.c', {
      b: { elevation: 15 },
      c: { elevation: 20 },
    });
    const wall: Zone = {
      shape: 'line',
      origin: { x: 0, y: 0.5 },
      direction: { x: 1, y: 0 },
      length: 60,
      width: 5,
      height: 20,
    };
    expect(creaturesIn(state(), wall).map(({ id }) => id)).toEqual(['A', 'b']);
    expect(squaresIn(state(), wall)).toHaveLength(5);
  });

  it('is measured to a point, in height too', async () => {
    const { state } = await scene('A.....');
    const far = (x: number, elevation?: number) =>
      distanceToPoint(state(), 'A', { x, y: 0.5 }, elevation);
    expect([far(0.5), far(1), far(3), far(3.5)]).toEqual([0, 0, 10, 15]);
    expect(far(0.5, 30)).toBe(30);
  });

  it('starts on the near side of a wall', async () => {
    const { state } = await scene('A..#..\n...#..\n...#..');
    const from = (x: number, y: number) => originFor(state(), 'A', { x, y });
    expect(from(2.5, 1.5)).toEqual({ x: 2.5, y: 1.5 });
    const { x, y } = from(5.5, 0.5);
    expect(y).toBe(0.5);
    expect(x).toBeGreaterThanOrEqual(2);
    expect(x).toBeLessThanOrEqual(3);
  });

  it('names the enemies that hinder a shot', async () => {
    const { state } = await scene('bAc');
    expect(harassersOf(state(), 'A')).toEqual(['b', 'c']);
    expect(harassersOf(state(), 'A', 'b')).toEqual(['c']);
  });
});

describe('an area that goes with a creature', () => {
  it('stays as far from it, then is left there', async () => {
    const { space, watch, turn, log, state } = await scene('A....b');
    watch({ id: 'torch', on: ['enter'] });
    await turn(async (ctx) => {
      const key = space.areas.add(ctx, { id: 'torch', zone: ball(0.5, 5) });
      space.areas.attach(ctx, key, { id: 'A', x: 1, y: 0 });
      await space.move(ctx, 'A', [at(1), at(2)]);
      expect(areaIn(ctx.value, key).zone).toMatchObject({
        origin: { x: 3.5, y: 0.5 },
        elevation: 0,
      });
      await space.move(ctx, 'A', [at(3)]);
      expect(log).toEqual(['torch b']);
      space.areas.attach(ctx, key, null);
      await space.move(ctx, 'A', [at(2)]);
    });
    expect(areaIn(state(), 'torch')).toMatchObject({
      zone: { origin: { x: 4.5, y: 0.5 } },
      follows: null,
    });
  });

  it('takes along what is beside it', async () => {
    const { space, turn } = await scene('A....b');
    await turn(async (ctx) => {
      const key = space.areas.add(ctx, {
        id: 'sphere',
        zone: ball(1.5, 2),
        beside: ball(1.5, 7),
      });
      await space.areas.move(ctx, key, ball(3.5, 2));
      expect(areaIn(ctx.value, key).beside).toEqual(ball(3.5, 7));
      const wall = space.areas.add(ctx, {
        id: 'sphere',
        zone: ball(1.5, 2),
        beside: { shape: 'emanation', from: 'A', distance: 5 },
      });
      await space.areas.move(ctx, wall, ball(3.5, 2));
      expect(areaIn(ctx.value, wall).beside).toMatchObject({ from: 'A' });
    });
  });
});

describe('each step in an area', () => {
  it('counts for who moves, not for who comes in', async () => {
    const { space, watch, turn, log } = await scene('A....b');
    watch({ id: 'thorns', on: ['enter', 'step'] });
    await turn(async (ctx) => {
      space.areas.add(ctx, { id: 'thorns', zone: ball(2.5, 7) });
      await space.move(ctx, 'A', [at(1), at(2), at(3), at(4)]);
    });
    expect(log).toEqual(['thorns A', 'thorns A', 'thorns A']);
  });
});

describe('what its definition puts on a creature', () => {
  it('ends outside, when the area binds it', async () => {
    const { space, watch, turn } = await scene('A...b');
    watch({
      id: 'web',
      on: ['enter'],
      affect: async (ctx, { source }, id, combat) =>
        combat.apply(ctx, id, {
          id: 'web',
          source,
          conditions: ['restrained'],
        }),
    });
    await turn(async (ctx) => {
      const isHeld = () =>
        hasCondition(ctx.value.combatants['A'], 'restrained');
      for (const binds of [true, false]) {
        const key = space.areas.add(ctx, { id: 'web', zone: square(1), binds });
        await space.move(ctx, 'A', [at(1)]);
        expect(isHeld()).toBe(true);
        space.put(ctx, 'A', at(0));
        expect(isHeld()).toBe(!binds);
        space.areas.end(ctx, key);
      }
    });
  });
});

describe('the light of a spell', () => {
  const lamp = { bright: 5, dim: 5 };
  const glow: AreaInput = { id: 'lamp', zone: ball(1.5, 1), sheds: lamp };

  it('is given by an area', async () => {
    const { space, turn } = await scene('A......b', {}, 'dark');
    await turn((ctx) => {
      expect(lightAt(ctx.value, at(1))).toBe('dark');
      const key = space.areas.add(ctx, glow);
      expect([1, 3, 5].map((x) => lightAt(ctx.value, at(x)))).toEqual([
        'bright',
        'dim',
        'dark',
      ]);
      space.areas.end(ctx, key);
      // That of a creature goes with an effect, not with an emanation.
      const zone: Zone = { shape: 'emanation', from: 'A', distance: 5 };
      space.areas.add(ctx, { ...glow, zone, level: 1 });
      expect(lightAt(ctx.value, at(1))).toBe('dark');
      space.areas.add(ctx, {
        id: 'night',
        zone: ball(1, 10),
        dark: true,
        level: 2,
        dispels: 2,
      });
      expect(Object.keys(ctx.value.space.areas)).toEqual(['night']);
    });
  });

  it('is given by a creature', async () => {
    const { space, combat, turn } = await scene('A......b', {}, 'dark');
    await turn((ctx) => {
      combat.apply(ctx, 'A', { id: 'light', modifiers: { sheds: lamp } });
      expect(lightAt(ctx.value, at(0))).toBe('bright');
      // Not by the token of who is no longer in the fight.
      const alone = { ...ctx.value, combatants: {} };
      expect(lightAt(alone, at(0))).toBe('dark');
      space.put(ctx, 'A', at(4));
      expect([0, 4].map((x) => lightAt(ctx.value, at(x)))).toEqual([
        'dark',
        'bright',
      ]);
    });
  });

  it('is ended by a stronger darkness that it reaches', async () => {
    const { space, turn, state } = await scene('A.........b', {}, 'dark');
    await turn((ctx) => {
      const lit = (x: number, level: number, id: string) =>
        space.areas.add(ctx, { ...glow, id, level, zone: ball(x, 1) });
      lit(1.5, 2, 'near');
      lit(1.5, 3, 'strong');
      lit(9.5, 0, 'far');
      space.areas.add(ctx, {
        id: 'night',
        zone: ball(4.5, 5),
        dark: true,
        level: 2,
        dispels: 2,
      });
    });
    expect(Object.keys(state().space.areas)).toEqual([
      'strong',
      'far',
      'night',
    ]);
  });

  it('is put out on a creature that the darkness reaches', async () => {
    const { space, combat, turn, state } = await scene(
      'A.b....c...d',
      {},
      'dark',
    );
    await turn((ctx) => {
      concentrate(combat, ctx, 'b', { on: 'faerie' });
      const lit = (id: string, name: string, level?: number, heldBy?: string) =>
        combat.apply(ctx, id, {
          id: name,
          source: 'b',
          modifiers: { sheds: lamp },
          ...(level !== undefined && { level }),
          ...(heldBy && { heldBy }),
        });
      lit('A', 'cantrip', 0);
      lit('A', 'torch');
      lit('A', 'day', 3);
      lit('b', 'faerie', 1, 'b');
      lit('d', 'cantrip', 0);
      space.areas.add(ctx, {
        id: 'night',
        zone: ball(1.5, 8),
        dark: true,
        level: 2,
        dispels: 2,
      });
    });
    const lights = (id: string) =>
      state().combatants[id].effects.map((effect) => effect.id);
    expect(['A', 'b', 'd'].map(lights)).toEqual([
      ['torch', 'day'],
      [],
      ['cantrip'],
    ]);
  });
});

describe('the walls that magic makes', () => {
  /** Across the map, on one column. */
  const wall = (x: number, more: Partial<AreaInput> = {}): AreaInput => ({
    id: 'wall',
    zone: {
      shape: 'line',
      origin: { x: x + 0.5, y: 0 },
      direction: { x: 0, y: 1 },
      length: 60,
      width: 5,
      height: 10,
    },
    terrain: { solid: true },
    ...more,
  });
  const ring = (radius: number, width = 5): Zone => ({
    shape: 'ring',
    origin: { x: 4.5, y: 4.5 },
    radius,
    width,
    height: 10,
  });
  const OPEN = Array(9).fill('.........').join('\n');

  it('stop the steps, and the sight unless they are clear', async () => {
    const { space, turn, state } = await scene('A.....b\n.......');
    await turn(async (ctx) => {
      const key = space.areas.add(ctx, wall(3));
      expect(viewOf(ctx.value, 'A', 'b')).toBeNull();
      expect(findRoute(ctx.value, 'A', at(5))).toBeNull();
      expect(
        (
          await space.move(
            ctx,
            'A',
            [1, 2, 3].map((x) => at(x)),
          )
        ).refusal,
      ).toMatchObject({ code: 'combat.blocked' });
      space.areas.end(ctx, key);
      space.areas.add(ctx, wall(3, { terrain: { solid: true, clear: true } }));
      expect(viewOf(ctx.value, 'A', 'b')).toBe('clear');
      expect(lineOfAttack(ctx.value, 'A', 'b').cover).toBe('total');
    });
    expect(findRoute(state(), 'b', at(0))).toBeNull();
  });

  it('push out who they catch, on the side that is chosen', async () => {
    const { space, turn, state } = await scene('A..b..c\n.......');
    await turn(async (ctx) => {
      space.areas.add(ctx, wall(3));
      expect(space.clear(ctx, ({ x }) => x > 3)).toEqual(['b']);
      expect(ctx.value.space.tokens['b'].x).toBe(4);
      // Nowhere on that side: anywhere.
      space.areas.add(ctx, wall(6));
      expect(space.clear(ctx, ({ x }) => x > 6)).toEqual(['c']);
      expect(space.clear(ctx)).toEqual([]);
    });
    expect(state().space.tokens['c'].x).toBe(5);
  });

  it('cut the other areas, which come back once they are gone', async () => {
    const { space, turn, watch, log } = await scene('A..b..c\n.......');
    watch({ id: 'fog', on: ['enter'] });
    await turn(async (ctx) => {
      const fog = space.areas.add(ctx, {
        id: 'fog',
        zone: ball(0.5, 40),
        effect: { modifiers: { speed: -5 } },
      });
      const inside = () => areaIn(ctx.value, fog).inside;
      expect(inside()).toEqual(['A', 'b', 'c']);
      const key = space.areas.add(ctx, wall(2));
      expect(inside()).toEqual(['A']);
      expect(currentSpeed(ctx.value.combatants['c'])).toBe(30);
      expect(areaIn(ctx.value, fog).squares).not.toContain('5,0');
      space.areas.end(ctx, key);
      expect(inside()).toEqual(['A', 'b', 'c']);
      expect(areaIn(ctx.value, fog).squares).toContain('5,0');
      expect(currentSpeed(ctx.value.combatants['c'])).toBe(25);
      await space.areas.settle(ctx);
    });
    // Nobody came in.
    expect(log).toEqual([]);
  });

  it('may be round', async () => {
    const { state } = await scene(`${OPEN}\nA........`);
    const squares = squaresIn(state(), ring(15));
    expect(squares).not.toContainEqual({ x: 4, y: 4 });
    expect(squares).toContainEqual({ x: 1, y: 4 });
    expect(squares).not.toContainEqual({ x: 2, y: 4 });
    expect(squares).toHaveLength(16);
    // Up to its height.
    const high = { ...ring(15), elevation: 20 };
    expect(isInZone(state(), high, 'A')).toBe(false);
  });

  it('may cover who is behind, as an arrow slit', async () => {
    const { space, turn } = await scene('A.....b\n.......');
    await turn((ctx) => {
      const terrain = { cover: 'three-quarters' as const };
      space.areas.add(ctx, wall(3, { terrain }));
      expect(lineOfAttack(ctx.value, 'A', 'b').cover).toBe('three-quarters');
    });
  });

  it('may only be thorns, slow to go through', async () => {
    const { space, turn, combat } = await scene('A......');
    await turn(async (ctx) => {
      space.areas.add(ctx, {
        id: 'thorns',
        zone: square(1),
        terrain: { difficult: 3 },
      });
      combat.apply(ctx, 'A', { id: 'free', modifiers: { unhindered: true } });
      // 20 feet, then 5, and 5.
      const path = [1, 2, 3].map((x) => at(x));
      expect((await space.move(ctx, 'A', path)).refusal).toBeNull();
      expect((await space.move(ctx, 'A', [at(4)])).refusal).not.toBeNull();
    });
  });
});

describe('what an area keeps out', () => {
  const shell: AreaInput = {
    id: 'shell',
    zone: { shape: 'emanation', from: 'A', distance: 5 },
    source: 'A',
    bars: { but: ['undead'] },
  };

  it('stops those it bars, but not from inside', async () => {
    const { space, turn, state } = await scene('A.b...c\n.......');
    await turn(async (ctx) => {
      space.areas.add(ctx, { ...shell, spared: ['c'] });
    });
    await turn(async (ctx) => {
      const { refusal } = await space.move(ctx, 'b', [at(1)]);
      expect(refusal).toEqual({
        code: 'combat.prevented',
        detail: { by: 'shell' },
      });
    });
    await turn(async (ctx) => {
      const path = [5, 4, 3].map((x) => at(x));
      expect((await space.move(ctx, 'c', path)).refusal).toBeNull();
    });
    await turn(async (ctx) => {
      // It comes over b.
      expect((await space.move(ctx, 'A', [at(1)])).refusal).toBeNull();
      expect(ctx.value.space.areas).toEqual({});
      space.areas.add(ctx, { ...shell, spared: ['c'] });
    });
    // Already in, b goes away.
    await turn(async (ctx) => {
      expect((await space.move(ctx, 'b', [at(2, 1)])).refusal).toBeNull();
      expect((await space.move(ctx, 'b', [at(3, 1)])).refusal).toBeNull();
      expect((await space.move(ctx, 'b', [at(2, 1)])).refusal).not.toBeNull();
    });
    expect(Object.keys(state().space.areas)).toEqual(['shell:A']);
  });

  it('may only bar some types', async () => {
    const { space, turn } = await scene('A..b');
    const zone = square(1);
    await turn(async (ctx) => {
      const key = space.areas.add(ctx, {
        id: 'circle',
        zone,
        bars: { types: ['fiend'] },
      });
      expect((await space.move(ctx, 'A', [at(1)])).refusal).toBeNull();
      space.areas.end(ctx, key);
      space.areas.add(ctx, {
        id: 'circle',
        zone: square(2),
        bars: { types: ['humanoid'] },
      });
      expect((await space.move(ctx, 'A', [at(2)])).refusal).not.toBeNull();
    });
  });

  it('may only act on some types', async () => {
    const { space, turn } = await scene('Ab');
    await turn((ctx) => {
      const key = space.areas.add(ctx, {
        id: 'ward',
        zone: ball(1, 20),
        types: ['fiend'],
        effect: { conditions: ['blinded'] },
      });
      expect(areaIn(ctx.value, key).inside).toEqual([]);
      expect(ctx.value.combatants['A'].effects).toEqual([]);
    });
  });

  it.each([
    ['in', 'failure', 'success'],
    ['both', 'failure', 'failure'],
    [undefined, 'success', 'success'],
  ] as const)('keeps from teleporting: %s', async (anchors, there, back) => {
    const { space, turn } = await scene('A......b');
    await turn(async (ctx) => {
      space.areas.add(ctx, {
        id: 'ward',
        zone: ball(6.5, 5),
        ...(anchors && { anchors }),
      });
      const go = async (id: string, x: number) =>
        (await space.teleport(ctx, id, at(x))).status;
      expect(await go('A', 6)).toBe(there);
      // From inside to inside, nothing changes.
      expect(await go('b', 6)).toBe('success');
      expect(await go('b', 1)).toBe(back);
    });
  });
});

describe('an area that drifts', () => {
  const cloud = (x: number, y: number): AreaInput => ({
    id: 'cloud',
    source: 'A',
    zone: ball(x, 5, y),
    drifts: 10,
  });
  const originOf = (state: SpaceState, key = 'cloud:A') => {
    const { zone } = areaIn(state, key);
    return zone.shape === 'emanation' ? null : zone.origin;
  };

  it('goes away from who made it, at the start of its turns', async () => {
    const { space, turn, state } = await scene('A..........b');
    await turn((ctx) => {
      space.areas.add(ctx, cloud(3, 0.5));
    });
    expect(originOf(state())).toEqual({ x: 3, y: 0.5 });
    await turn();
    await turn();
    expect(originOf(state())).toEqual({ x: 5, y: 0.5 });
  });

  it('stops at a wall, and stays right above its maker', async () => {
    const { space, turn, state } = await scene('A...#...b');
    await turn((ctx) => {
      space.areas.add(ctx, cloud(3.5, 0.5));
      space.areas.add(ctx, cloud(0.5, 0.5));
      space.areas.add(ctx, {
        ...cloud(0, 0),
        zone: { shape: 'emanation', from: 'A', distance: 5 },
      });
    });
    await turn();
    await turn();
    expect(originOf(state())).toEqual({ x: 3.5, y: 0.5 });
    expect(originOf(state(), 'cloud:A:2')).toEqual({ x: 0.5, y: 0.5 });
  });

  it('may end on its way, with the others', async () => {
    const { space, turn, state } = await scene('A..b..c', {});
    await turn((ctx) => {
      for (const x of [1.5, 5.5]) {
        space.areas.add(ctx, {
          ...cloud(x, 0.5),
          zone: ball(x, 2),
          heldBy: 'A',
          bars: { types: ['humanoid'] },
        });
      }
      concentrate(space.combat, ctx, 'A', {
        on: 'cloud',
        until: null,
        onCreatures: false,
      });
    });
    await turn();
    await turn();
    await turn();
    expect(state().space.areas).toEqual({});
  });
});

it('acts beside itself at the start of a turn, when it is asked to', async () => {
  const { space, turn, watch, log } = await scene('Ab.....c');
  watch({ id: 'spirit', on: ['start'] });
  await turn((ctx) => {
    space.areas.add(ctx, {
      id: 'spirit',
      zone: square(2),
      beside: ball(2.5, 7),
      besideOn: 'start',
      types: ['humanoid'],
    });
  });
  expect(log).toEqual([]);
  await turn();
  expect(log).toEqual(['spirit b']);
  await turn();
  await turn();
  expect(log).toEqual(['spirit b']);
});

it('keeps a note in the data of an area', async () => {
  const { space, turn, state } = await scene('A');
  await turn((ctx) => {
    space.areas.add(ctx, { id: 'ward', zone: square(0), data: { left: 3 } });
    space.areas.note(ctx, 'ward', { dealt: 5 });
    expect(() => space.areas.note(ctx, 'other', {})).toThrow('other');
  });
  expect(areaIn(state(), 'ward').data).toEqual({ left: 3, dealt: 5 });
});
