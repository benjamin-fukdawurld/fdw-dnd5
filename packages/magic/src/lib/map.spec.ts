import type { Creature } from '@fdw-dnd5/character';
import {
  Combat,
  concentrationOf,
  createCombatant,
  currentSpeed,
  endConcentration,
  type CombatRefusal,
  type Context,
} from '@fdw-dnd5/combat';
import {
  declineAll,
  hasCondition,
  resourceLeft,
  type Decide,
} from '@fdw-dnd5/effects';
import {
  Space,
  createBattlefield,
  type SpaceState,
  type Terrain,
} from '@fdw-dnd5/space';
import { defineOrders } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';
import { parseGrid } from '@fdw-tgk/grid';
import {
  Magic,
  MapMagic,
  spellSlots,
  type CastRequest,
  type MapCastRequest,
  type MapCasting,
  type Spell,
  type Spells,
} from '../index.js';

/** Spells cast on a map. Those here only serve the tests. */

const base = {
  school: 'evocation',
  classes: ['wizard'],
  range: 60,
  components: {},
} as const;
const MINUTE = { amount: 1, unit: 'minute' } as const;
const fire = (dice: string, more?: string) => [
  { dice, more, type: 'fire' as const },
];
const lasting = { ...base, level: 1, concentration: true, duration: MINUTE };

const SPELLS: Spells = Object.fromEntries(
  Object.entries<Omit<Spell, 'id'>>({
    bolt: { ...base, level: 0, attack: 'ranged', damage: fire('1d10') },
    jab: { ...base, level: 0, range: 'touch', attack: 'melee' },
    glance: { ...base, level: 0, targets: { seen: true } },
    vigor: { ...base, level: 1, range: 'self', temporary: { dice: '5' } },
    ball: {
      ...base,
      level: 1,
      area: { shape: 'sphere', size: 5, more: 5 },
      save: { ability: 'dexterity', half: true },
      damage: fire('8'),
    },
    pillar: { ...base, level: 1, area: { shape: 'cylinder', size: 5 } },
    cone: {
      ...base,
      level: 1,
      range: 'self',
      area: { shape: 'cone', size: 15 },
    },
    box: { ...base, level: 1, area: { shape: 'cube', size: 10 } },
    fog: {
      ...lasting,
      area: { shape: 'sphere', size: 10 },
      lasting: { on: [], terrain: { obscured: 'heavily' } },
    },
    slick: {
      ...base,
      components: { verbal: true },
      level: 1,
      duration: MINUTE,
      area: { shape: 'square', size: 10 },
      save: { ability: 'dexterity' },
      prone: true,
      lasting: {
        on: ['appear', 'enter', 'end'],
        terrain: { difficult: true },
      },
    },
    beam: {
      ...lasting,
      area: { shape: 'cylinder', size: 2, height: 40 },
      save: { ability: 'constitution', half: true },
      damage: fire('10', '2'),
      lasting: {
        on: ['appear', 'enter', 'end'],
        limit: 'turn',
        light: 'dim',
        moves: { cost: 'action', feet: 20 },
      },
    },
    orb: {
      ...lasting,
      area: { shape: 'sphere', size: 2 },
      lasting: { moves: { cost: 'bonusAction', feet: 30 } },
    },
    aura: {
      ...lasting,
      range: 'self',
      area: { shape: 'emanation', size: 10 },
      save: { ability: 'wisdom', half: true },
      damage: fire('6'),
      lasting: {
        on: ['enter', 'end'],
        limit: 'turn',
        inside: { modifiers: { halvesSpeed: true } },
        spares: true,
      },
    },
    wall: {
      ...lasting,
      area: { shape: 'line', size: 60, height: 20 },
      save: { ability: 'dexterity', half: true },
      damage: fire('10'),
      lasting: {
        on: ['appear', 'enter', 'end'],
        limit: 'entry',
        unavoidable: true,
        terrain: { opaque: true },
        beside: 10,
      },
    },
    night: {
      ...lasting,
      area: { shape: 'sphere', size: 10 },
      lasting: { on: [], dark: true, dispels: 1 },
    },
    sun: {
      ...base,
      level: 1,
      duration: MINUTE,
      area: { shape: 'sphere', size: 10 },
      lasting: { on: [], light: 'bright', glow: 10, dispels: 2 },
    },
    garden: {
      ...base,
      level: 1,
      time: MINUTE,
      duration: MINUTE,
      area: { shape: 'sphere', size: 5 },
      lasting: { on: [], terrain: { difficult: true } },
    },
    unravel: { ...base, level: 3, dispels: true },
    lamp: {
      ...base,
      level: 0,
      range: 'touch',
      duration: MINUTE,
      once: true,
      area: { shape: 'sphere', size: 10 },
      lasting: { on: [], light: 'bright', portable: true },
    },
    torch: {
      ...base,
      level: 0,
      range: 'self',
      duration: MINUTE,
      effect: { modifiers: { sheds: { bright: 10, dim: 10 } } },
    },
    hop: { ...base, level: 1, range: 'self', teleports: 15 },
    knife: {
      ...base,
      level: 1,
      damage: fire('1'),
      then: { around: 5, damage: fire('2') },
    },
    guide: { ...base, level: 0, range: 'self', weapons: 'any', weapon: {} },
    bolts: {
      ...lasting,
      area: { shape: 'sphere', size: 5 },
      options: { thin: { damage: fire('2') }, thick: { damage: fire('4') } },
      again: { cost: 'action' },
    },
    wind: {
      ...lasting,
      range: 'self',
      area: { shape: 'line', size: 30, width: 10 },
      lasting: {
        on: [],
        follows: true,
        moves: { cost: 'bonusAction', feet: 0, turns: true },
      },
    },
    ring: {
      ...lasting,
      range: 'self',
      area: { shape: 'emanation', size: 10, others: true },
      lasting: {
        on: [],
        inside: { modifiers: { speed: 10 } },
        self: true,
        follows: true,
      },
    },
    ember: {
      ...lasting,
      area: { shape: 'square', size: 5 },
      damage: fire('3'),
      lasting: {
        on: ['enter', 'end'],
        beside: 5,
        sheds: { bright: 10, dim: 0 },
        moves: { cost: null, feet: 10 },
      },
    },
    net: {
      ...lasting,
      area: { shape: 'square', size: 10, others: true },
      effect: { conditions: ['restrained'] },
      lasting: { binds: true },
    },
    ball2: {
      ...lasting,
      area: { shape: 'sphere', size: 5 },
      lasting: { beside: 5, on: [] },
    },
    crowd: { ...base, level: 1, area: { shape: 'cube', size: 40, chosen: 2 } },
    grow: { ...lasting, effect: { modifiers: { grows: 1 } } },
    giant: { ...lasting, effect: { modifiers: { size: 'huge' } } },
    // Those of the higher levels.
    hoop: {
      ...lasting,
      area: { shape: 'ring', size: 15, width: 5, height: 20 },
      save: { ability: 'dexterity', half: true },
      damage: fire('10'),
      lasting: {
        on: ['appear', 'end'],
        limit: 'entry',
        unavoidable: true,
        terrain: { opaque: true },
        beside: 10,
        besideOn: 'end',
      },
    },
    rampart: {
      ...lasting,
      area: { shape: 'line', size: 60, height: 20 },
      options: { straight: {}, round: { area: { shape: 'ring', size: 15 } } },
      lasting: { on: [], terrain: { solid: true } },
    },
    block: {
      ...lasting,
      area: { shape: 'cube', size: 5 },
      lasting: { on: [], terrain: { solid: true } },
    },
    globe: {
      ...lasting,
      range: 'self',
      area: { shape: 'emanation', size: 5, fixed: true },
      lasting: { on: [], shields: 0, anchors: 'both', drifts: 10 },
    },
    crush: { ...base, level: 1, breaks: ['rampart'] },
    circle: {
      ...lasting,
      area: { shape: 'square', size: 10 },
      damage: fire('3'),
      lasting: { on: ['appear'], typed: true },
    },
    shelter: {
      ...lasting,
      range: 'self',
      area: { shape: 'emanation', size: 5, others: true },
      lasting: { on: [], typed: 'barred', self: true, inside: {} },
    },
    tomb: {
      ...lasting,
      area: { shape: 'square', size: 10 },
      lasting: { on: [], bars: { types: ['undead'] } },
    },
    guards: {
      ...lasting,
      area: { shape: 'square', size: 15 },
      save: { ability: 'dexterity' },
      damage: fire('10'),
      lasting: { on: ['end'], damage: fire('4'), worth: 7 },
    },
    clutch: {
      ...lasting,
      area: { shape: 'square', size: 15 },
      damage: fire('2'),
      effect: { conditions: ['restrained'] },
      lasting: { on: ['appear', 'end'], single: true },
    },
    aria: {
      ...lasting,
      range: 'self',
      area: { shape: 'emanation', size: 10 },
      definition: {},
      lasting: { on: [], inside: { modifiers: { speed: -5 } } },
    },
    door: {
      ...base,
      level: 1,
      range: 'self',
      teleports: {
        ...{ feet: 50, blind: true, along: 1 },
        mishap: [{ dice: '4', type: 'force' }],
      },
    },
    counter: {
      ...base,
      level: 3,
      time: 'reaction',
      trigger: { on: 'casting' },
      targets: { seen: true },
      save: { ability: 'constitution' },
      counters: true,
    },
    // The mightiest ones.
    swarm: {
      ...base,
      level: 1,
      area: { shape: 'sphere', size: 5, count: 3 },
      save: { ability: 'dexterity', half: true },
      damage: fire('10'),
    },
    hail: {
      ...base,
      level: 1,
      area: { shape: 'cube', size: 10, count: 3, joined: true },
      damage: fire('6'),
    },
    prison: {
      ...base,
      level: 1,
      duration: MINUTE,
      area: { shape: 'cube', size: 15, centered: true },
      lasting: { on: [], closed: 'cage', escape: 'charisma' },
    },
    manor: {
      ...base,
      level: 1,
      duration: MINUTE,
      area: { shape: 'cube', size: 10, centered: true },
      lasting: { on: [], vacant: true, steady: true },
    },
    nullify: {
      ...lasting,
      range: 'self',
      area: { shape: 'emanation', size: 10 },
      lasting: { on: [], quells: true },
    },
    surge: {
      ...lasting,
      area: { shape: 'line', size: 30, height: 10 },
      save: { ability: 'strength', half: true },
      damage: fire('6'),
      lasting: { carries: true, sinks: 5, drifts: 10, on: ['appear'] },
    },
    tempest: {
      ...lasting,
      area: { shape: 'cylinder', size: 30, height: 40 },
      damage: fire('1'),
      favors: { temporary: { dice: '7' } },
      lasting: {
        on: ['appear', 'end'],
        rounds: [
          { damage: fire('2') },
          { strikes: 1, damage: fire('10') },
          {
            damage: fire('3'),
            terrain: { difficult: true },
            inside: { modifiers: { halvesSpeed: true } },
          },
        ],
      },
    },
    pulse: {
      ...lasting,
      area: { shape: 'sphere', size: 15 },
      damage: fire('4'),
      lasting: { on: ['source-end'] },
    },
    bead: {
      ...lasting,
      area: { shape: 'sphere', size: 15 },
      save: { ability: 'dexterity', half: true },
      damage: [
        { dice: '2d6+1', type: 'fire' },
        { dice: '1', type: 'cold' },
      ],
      options: { heavy: {}, light: { damage: fire('2d6') } },
      lasting: { on: [], bursts: '1d6' },
    },
    rune: {
      ...base,
      level: 1,
      duration: 'dispelled',
      area: { shape: 'sphere', size: 15 },
      damage: fire('5'),
      lasting: {
        on: ['enter', 'end'],
        limit: 'turn',
        waits: { lasts: MINUTE, light: 'dim' },
      },
    },
    trap: {
      ...base,
      level: 1,
      duration: 'dispelled',
      area: { shape: 'sphere', size: 15 },
      damage: fire('5'),
      lasting: { on: [], waits: {} },
    },
    lustre: {
      ...base,
      level: 1,
      duration: MINUTE,
      area: { shape: 'sphere', size: 15 },
      lasting: { on: [], waits: { lasts: MINUTE } },
    },
    veil: {
      ...base,
      level: 1,
      duration: MINUTE,
      area: { shape: 'line', size: 30, height: 20 },
      options: {
        flat: {},
        round: { area: { shape: 'ring', size: 10, height: 20 } },
        disc: { area: { shape: 'sphere', size: 5 } },
      },
      lasting: {
        on: ['enter'],
        layers: {
          red: { damage: fire('30') },
          blue: { damage: fire('40') },
          green: { damage: fire('1') },
        },
        near: { feet: 20, deeds: { damage: fire('1') } },
      },
    },
    upend: {
      ...lasting,
      area: { shape: 'cylinder', size: 10, height: 40 },
      save: { ability: 'dexterity' },
      lasting: { on: ['appear', 'enter'], upward: true },
    },
    float: {
      ...lasting,
      area: { shape: 'sphere', size: 10 },
      lasting: { on: ['appear'], upward: true },
    },
  }).map(([id, spell]) => [id, { id, ...spell }]),
);
const ids = Object.keys(SPELLS);

const LEGEND: Record<string, Terrain> = {
  '#': { solid: true },
  _: { cover: 'half' },
};
const { act } = defineOrders(['act']);
type Ctx = Context<SpaceState>;

/** The creatures play in alphabetical order; `a` casts, `A` too. */
async function scene(
  drawing: string,
  rolls: number[] = [],
  decide: Decide = declineAll,
) {
  const { grid, marks } = parseGrid(drawing, LEGEND);
  const names = Object.keys(marks).sort();
  const combat = new Combat<SpaceState>(
    loadedRoller([...names.map((_, index) => 20 - index), ...rolls]),
    { decide },
  );
  const space = new Space(combat);
  const magic = new MapMagic(space, SPELLS);
  const sheet = (id: string): Creature => ({
    id,
    abilities: {
      strength: 10,
      dexterity: 10,
      constitution: 10,
      intelligence: 16,
      wisdom: 10,
      charisma: 10,
    },
    proficiencyBonus: 2,
    saves: [],
    skills: {},
    spellcasting: [
      {
        id: 'wizard',
        ability: 'intelligence',
        cantrips: ids.filter((spell) => SPELLS[spell].level === 0),
        prepared: ids.filter((spell) => SPELLS[spell].level > 0),
      },
    ],
  });
  const { state: first } = await space.begin(
    names.map((id) =>
      createCombatant({
        creature: sheet(id),
        hitPoints: 60,
        resources: spellSlots([{ progression: 'full', level: 6 }]),
      }),
    ),
    createBattlefield({
      grid,
      tokens: Object.fromEntries(
        names.map((id) => [
          id,
          { ...marks[id][0], side: id < 'a' ? 'heroes' : 'foes' },
        ]),
      ),
    }),
  );
  let state = first;
  const cast = async (
    ctx: Ctx,
    spell: string,
    request?: MapCastRequest,
  ): Promise<MapCasting> => {
    const run = await magic.cast(ctx, 'A', spell, request);
    if (run.status === 'failure') throw new Error(run.reason.code);
    return run.value;
  };
  return {
    space,
    combat,
    magic,
    cast,
    state: () => state,
    left: (id: string) => state.combatants[id].hitPoints.current,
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
        .finally(() => combat.turn.removeBySource('test'));
      if (run.status === 'failure') throw new Error(run.reason.code);
      state = run.value;
    },
  };
}

const at = (x: number, y = 0) => ({ x, y });
const spot = (x: number, y = 0) => ({ x: x + 0.5, y: y + 0.5 });
const codeOf = (run: { status: string; reason?: CombatRefusal }) =>
  run.reason?.code;
/** What was thrown first, under what the pipelines say of it. */
const thrownBy = async (run: Promise<unknown>): Promise<string> => {
  let error = await run.then(
    () => new Error('nothing'),
    (reason: Error) => reason,
  );
  while (error.cause instanceof Error) error = error.cause;
  return error.message;
};
const never = (): never => {
  throw new Error('This cannot fail');
};
const targetsOf = ({ targets }: MapCasting) => targets.map(({ id }) => id);

describe('the targets on the map', () => {
  it('has their distance, their cover, and who sees whom', async () => {
    const { cast, turn } = await scene('A._.b', [15, 4]);
    await turn(async (ctx) => {
      const { targets, outcomes, zone, area } = await cast(ctx, 'bolt', {
        targets: ['b'],
      });
      expect(targets).toEqual([
        { id: 'b', distance: 20, cover: 'half', unseen: [] },
      ]);
      expect(outcomes[0].test?.difficulty).toBe(12);
      expect([zone, area]).toEqual([null, null]);
    });
  });

  it('is refused too far, behind a wall, or unseen', async () => {
    const { magic, cast, turn } = await scene('Ac#b..........d');
    await turn(async (ctx) => {
      const refused = async (spell: string, id: string) =>
        codeOf(await magic.cast(ctx, 'A', spell, { targets: [id] }));
      expect(await refused('bolt', 'b')).toBe('combat.covered');
      expect(await refused('jab', 'd')).toBe('combat.covered');
      ctx.update((draft) => {
        draft.space.grid.tiles = {};
      });
      expect(await refused('bolt', 'd')).toBe('combat.out-of-range');
      ctx.update((draft) => {
        draft.space.ambient = 'dark';
      });
      expect(await refused('glance', 'b')).toBe('combat.unseen');
    });
    expect(await thrownBy(turn((ctx) => cast(ctx, 'bolt')))).toContain(
      'needs a target',
    );
  });

  it('is hindered by any enemy next to the caster', async () => {
    const { cast, turn } = await scene('bA..c', [15, 4, 3, 15, 3]);
    await turn(async (ctx) => {
      const targets = [{ id: 'c', situation: { disadvantage: ['wind'] } }];
      const { outcomes } = await cast(ctx, 'bolt', { targets });
      expect(outcomes[0].test?.disadvantage).toEqual([
        'wind',
        'enemy too close',
      ]);
    });
  });

  it('may be the caster', async () => {
    const { cast, turn, state } = await scene('A.b');
    await turn((ctx) => cast(ctx, 'vigor'));
    await turn();
    await turn((ctx) => cast(ctx, 'glance', { targets: ['A'] }));
    expect(state().combatants['A'].hitPoints.temporary).toBe(5);
  });
});

describe('an area on the map', () => {
  it('finds who is inside, with their cover', async () => {
    const { cast, turn, left } = await scene('A....b_c.d', [10, 11]);
    await turn(async (ctx) => {
      const casting = await cast(ctx, 'ball', {
        at: spot(5),
        slot: 'spell-slot:2',
      });
      expect(casting.zone).toEqual({
        shape: 'sphere',
        radius: 10,
        origin: spot(5),
        elevation: 0,
      });
      expect(casting.targets).toMatchObject([
        { id: 'b' },
        { id: 'c', cover: 'half' },
      ]);
      expect(casting.area).toBeNull();
    });
    // Difficulty 13: only the cover makes the second one succeed.
    expect([left('b'), left('c'), left('d')]).toEqual([52, 56, 60]);
  });

  it('starts at a creature, or on the near side of a wall', async () => {
    const { cast, turn } = await scene('A.b#c');
    await turn(async (ctx) => {
      expect(targetsOf(await cast(ctx, 'pillar', { at: 'b' }))).toEqual(['b']);
    });
    await turn();
    await turn();
    await turn(async (ctx) => {
      const casting = await cast(ctx, 'pillar', { at: 'c' });
      expect(casting.zone).toMatchObject({ height: 5, elevation: 0 });
      expect(targetsOf(casting)).not.toContain('c');
      expect(targetsOf(casting)).toContain('b');
    });
  });

  it('goes from the caster, or where it is told', async () => {
    const { cast, turn } = await scene('....\nAbc.\n....\n.d..');
    await turn(async (ctx) => {
      expect(targetsOf(await cast(ctx, 'cone', { at: 'b' }))).toEqual([
        'b',
        'c',
      ]);
    });
    for (let i = 0; i < 3; i += 1) await turn();
    await turn(async (ctx) => {
      const casting = await cast(ctx, 'box', {
        at: { x: 1, y: 2 },
        toward: spot(1, 9),
      });
      expect(targetsOf(casting)).toEqual(['d']);
    });
    for (let i = 0; i < 3; i += 1) await turn();
    await turn(async (ctx) => {
      const casting = await cast(ctx, 'box', { at: { x: 1, y: 1.5 } });
      expect(targetsOf(casting)).toEqual(['b', 'c']);
    });
  });

  it('is refused too far, and needs a place', async () => {
    const { magic, cast, turn, state } = await scene('A...............');
    await turn(async (ctx) => {
      const run = await magic.cast(ctx, 'A', 'fog', { at: spot(15) });
      expect(codeOf(run)).toBe('combat.out-of-range');
    });
    expect(await thrownBy(turn((ctx) => cast(ctx, 'fog')))).toContain(
      'needs a place',
    );
    const spared = { at: spot(3), spared: ['A'] };
    expect(await thrownBy(turn((ctx) => cast(ctx, 'fog', spared)))).toContain(
      'spares nobody',
    );
    const { areas } = state().space;
    expect(areas).toEqual({});
  });
});

describe('an area that lasts', () => {
  it('stays with the concentration', async () => {
    const { cast, combat, turn, state } = await scene('A...b');
    await turn(async (ctx) => {
      const { area, outcomes } = await cast(ctx, 'fog', { at: 'b' });
      expect([area, outcomes]).toEqual(['fog:A', []]);
      expect(ctx.value.space.areas['fog:A']).toMatchObject({
        level: 1,
        heldBy: 'A',
        source: 'A',
        inside: ['b'],
      });
      expect(concentrationOf(ctx.value.combatants['A'])?.data).toEqual({
        on: 'fog',
        onCreatures: false,
      });
    });
    await turn();
    await turn((ctx) => endConcentration(combat, ctx, 'A'));
    expect(state().space.areas).toEqual({});
  });

  it('ends after its duration, and with another spell', async () => {
    const { cast, turn, state } = await scene('A...b');
    const keys = () => Object.keys(state().space.areas);
    await turn((ctx) => cast(ctx, 'fog', { at: 'b' }));
    await turn();
    await turn((ctx) => cast(ctx, 'orb', { at: 'b' }));
    expect(keys()).toEqual(['orb:A']);
    for (let i = 0; i < 19; i += 1) await turn();
    expect(keys()).toEqual(['orb:A']);
    await turn();
    expect(keys()).toEqual([]);
    expect(concentrationOf(state().combatants['A'])).toBeUndefined();
  });

  it('makes who is there, comes in or stays fall', async () => {
    const { space, cast, turn, state } = await scene(
      'A..b.c',
      [12, 13, 12, 5, 13],
    );
    const isProne = (id: string) =>
      hasCondition(state().combatants[id], 'prone');
    await turn(async (ctx) => {
      const { outcomes } = await cast(ctx, 'slick', { at: { x: 3, y: 0 } });
      expect(outcomes).toMatchObject([
        { id: 'b', affected: true, test: { against: ['prone'] } },
      ]);
      expect(hasCondition(ctx.value.combatants['b'], 'prone')).toBe(true);
    });
    await turn(async (ctx) => {
      expect((await space.combat.standUp(ctx, 'b')).status).toBe('success');
    });
    // It saved at the end of its turn.
    expect(isProne('b')).toBe(false);
    await turn(async (ctx) => {
      const { path } = await space.move(ctx, 'c', [at(4)]);
      expect(path).toHaveLength(1);
      space.put(ctx, 'b', at(5));
      const moved = await space.move(ctx, 'c', [at(3), at(2)]);
      expect(moved).toMatchObject({
        path: [at(3)],
        refusal: { code: 'combat.prone' },
      });
    });
    expect(isProne('c')).toBe(true);
  });

  it('acts once per turn, and moves for an action', async () => {
    const { magic, cast, turn, left } = await scene(
      'A.b.c.....',
      [5, 5, 15, 5, 5],
    );
    await turn(async (ctx) => {
      await cast(ctx, 'beam', { at: 'b', slot: 'spell-slot:2' });
      const run = await magic.move(ctx, 'A', 'beam', spot(3));
      expect(codeOf(run)).toBe('combat.spent');
    });
    expect(left('b')).toBe(48);
    // At the end of its own turn.
    await turn();
    expect(left('b')).toBe(36);
    await turn();
    await turn(async (ctx) => {
      expect(codeOf(await magic.move(ctx, 'A', 'beam', spot(9)))).toBe(
        'combat.too-far',
      );
      expect(codeOf(await magic.move(ctx, 'A', 'orb', spot(3)))).toBe(
        'combat.no-area',
      );
      const run = await magic.move(ctx, 'A', 'beam', spot(4));
      expect(run.status).toBe('success');
    });
    const still = turn((ctx) => magic.move(ctx, 'A', 'fog', spot(3)));
    expect(await thrownBy(still)).toContain('does not move');
    // Already in it, then hit on the way, with a success.
    expect([left('b'), left('c')]).toEqual([36, 54]);
  });

  it('moves for a bonus action too', async () => {
    const { magic, cast, turn, state } = await scene('A.......');
    await turn(async (ctx) => {
      await cast(ctx, 'orb', { at: spot(2) });
      const to = { ...spot(5), elevation: 10 };
      expect((await magic.move(ctx, 'A', 'orb', to)).status).toBe('success');
    });
    expect(state().space.areas['orb:A'].zone).toMatchObject({
      origin: spot(5),
      elevation: 10,
    });
  });

  it('surrounds its caster, but not those it spares', async () => {
    const { space, cast, turn, state, left } = await scene('A..bC.', [15, 5]);
    await turn(async (ctx) => {
      const { outcomes } = await cast(ctx, 'aura', { spared: ['C'] });
      expect(outcomes).toEqual([]);
      await space.move(ctx, 'A', [at(1)]);
      expect(currentSpeed(ctx.value.combatants['b'])).toBe(15);
      await space.move(ctx, 'A', [at(2)]);
    });
    expect(currentSpeed(state().combatants['C'])).toBe(30);
    expect([left('b'), left('C')]).toEqual([57, 60]);
    // The end of the turn of C, spared, then that of b.
    await turn();
    await turn();
    expect([left('b'), left('C')]).toEqual([51, 60]);
  });

  it('burns on one side of a wall, without a save', async () => {
    const map = '..b..\n..c..\nA.d..\n..e..\n..f..';
    const { cast, turn, left } = await scene(map, [5]);
    await turn((ctx) =>
      cast(ctx, 'wall', {
        at: { x: 1, y: 2.5 },
        toward: { x: 5, y: 2.5 },
        side: 'left',
        length: 10,
      }),
    );
    for (let i = 0; i < 5; i += 1) await turn();
    expect(['b', 'c', 'd', 'e', 'f'].map(left)).toEqual([50, 50, 40, 60, 60]);
  });

  it('burns on the right by default', async () => {
    const { cast, turn, left } = await scene('.b.\n...\nA..\n.c.\n.d.');
    await turn((ctx) => cast(ctx, 'wall', { at: { x: 1, y: 2.5 } }));
    for (let i = 0; i < 3; i += 1) await turn();
    expect(['b', 'c', 'd'].map(left)).toEqual([60, 50, 50]);
  });

  it('is not left by who loses the spell at once', async () => {
    // The caster is in it, and fails to hold on.
    const { cast, turn, state, left } = await scene('A.b', [5, 5]);
    await turn(async (ctx) => {
      const { area } = await cast(ctx, 'beam', { at: 'A' });
      expect(area).toBeNull();
    });
    expect(left('A')).toBe(50);
    expect(state().space.areas).toEqual({});
  });

  it('is dispelled by a stronger light', async () => {
    const { cast, turn } = await scene('A......b');
    await turn(async (ctx) => {
      expect((await cast(ctx, 'sun', { at: 'b' })).area).toBe('sun:A');
    });
    await turn();
    await turn(async (ctx) => {
      const { area } = await cast(ctx, 'night', { at: 'b' });
      expect(area).toBeNull();
      expect(Object.keys(ctx.value.space.areas)).toEqual(['sun:A']);
      const { A } = ctx.value.combatants;
      expect(concentrationOf(A)).toBeUndefined();
      expect(
        resourceLeft(ctx.value.combatants['A'].resources, 'spell-slot:1'),
      ).toBe(2);
    });
  });

  it('ends when its caster wants it to', async () => {
    const { magic, cast, turn, state } = await scene('A...b', [15]);
    await turn((ctx) => cast(ctx, 'slick', { at: { x: 4, y: 0 } }));
    await turn((ctx) => {
      expect(Object.keys(ctx.value.space.areas)).toEqual(['slick:A']);
      return magic.space.combat.action(ctx, 'Leave', async (child) => {
        magic.space.put(child, 'b', at(1));
      });
    });
    await turn((ctx) => magic.dismiss(ctx, 'A', 'slick'));
    expect(state().space.areas).toEqual({});
  });
});

it('refuses a spell that makes no sense', () => {
  const magic = (spell: Partial<Spell>) => () =>
    new Magic(new Combat(() => 1), {
      odd: { id: 'odd', ...lasting, ...spell },
    });
  expect(magic({ lasting: {} })).toThrow('has no area');
  const area = { shape: 'sphere', size: 5 } as const;
  expect(magic({ area, effect: {}, lasting: { inside: {} } })).toThrow(
    'has two effects',
  );
});

describe('what the map says to the spells', () => {
  const willing: Decide = (kind) =>
    (kind === 'reaction' ? true : null) as never;

  it('counters who is seen, within range', async () => {
    for (const [drawing, counteredBy] of [
      ['A....b', 'b'],
      ['A..#.b', undefined],
      ['A.............b', undefined],
    ] as const) {
      const { magic, turn } = await scene(drawing, [1, 1, 1], willing);
      await turn(async (ctx) => {
        const run = await magic.cast(ctx, 'A', 'slick', {
          at: { x: 1, y: 0 },
        });
        expect(run).toMatchObject({ status: 'success' });
        if (run.status === 'failure') return;
        expect(run.value.counteredBy).toBe(counteredBy);
        // It leaves nothing.
        expect(run.value.area === null).toBe(counteredBy !== undefined);
      });
    }
  });

  it('dispels an area by its key, or that of a creature', async () => {
    const { magic, space, cast, turn, state } = await scene(
      'A..b',
      Array<number>(8).fill(1),
    );
    await turn(async (ctx) => {
      const { area } = await cast(ctx, 'fog', { at: { x: 2, y: 0 } });
      expect(area).toBe('fog:A');
    });
    await turn(async (ctx) => {
      const run = await magic.cast(ctx, 'b', 'unravel', { aimedAt: 'fog:A' });
      expect(run).toMatchObject({
        value: {
          aimedAt: 'fog:A',
          outcomes: [
            {
              id: 'fog:A',
              affected: true,
              dispelled: [{ spell: 'fog', source: 'A', level: 1 }],
            },
          ],
        },
      });
      expect(ctx.value.space.areas).toEqual({});
      expect(concentrationOf(ctx.value.combatants['A'])).toBeUndefined();
      const gone = await magic.cast(ctx, 'b', 'unravel', { aimedAt: 'fog:A' });
      expect(gone).toMatchObject({ reason: { code: 'combat.no-effect' } });
    });
    // Those that move with a creature go with it, unless they are no spell.
    for (const request of [{ targets: ['A'] }, { aimedAt: 'aura:A' }]) {
      await turn(async (ctx) => {
        await cast(ctx, 'aura');
        for (const [id, zone] of [
          ['smell', { shape: 'emanation', from: 'A', distance: 5 }],
          ['smoke', { shape: 'sphere', radius: 5, origin: { x: 0, y: 0 } }],
        ] as const) {
          if (!ctx.value.space.areas[id]) space.areas.add(ctx, { id, zone });
        }
      });
      await turn(async (ctx) => {
        const run = await magic.cast(ctx, 'b', 'unravel', request);
        expect(run).toMatchObject({
          value: { outcomes: [{ dispelled: [{ spell: 'aura' }] }] },
        });
      });
      expect(Object.keys(state().space.areas)).toEqual(['smell', 'smoke']);
    }
  });

  it('leaves what is no spell, or too far', async () => {
    const { magic, space, turn } = await scene('A.....................');
    await turn(async (ctx) => {
      const { areas } = space;
      areas.add(ctx, {
        id: 'smoke',
        zone: { shape: 'sphere', radius: 5, origin: { x: 1, y: 0 } },
      });
      areas.add(ctx, {
        id: 'mist',
        level: 1,
        zone: { shape: 'sphere', radius: 5, origin: { x: 20, y: 0 } },
      });
      const code = async (aimedAt: string) => {
        const run = await magic.cast(ctx, 'A', 'unravel', { aimedAt });
        return run.status === 'failure' ? run.reason.code : null;
      };
      expect(await code('smoke')).toBe('combat.no-effect');
      expect(await code('mist')).toBe('combat.out-of-range');
    });
  });

  it('places a spell once it is released, or its casting over', async () => {
    const { magic, turn, state } = await scene(
      'A...b',
      Array<number>(20).fill(1),
      (kind, { source }) =>
        (kind === 'reaction' && source === 'slick' ? true : null) as never,
    );
    await turn(async (ctx) => {
      const run = await magic.ready(ctx, 'A', 'slick', { trigger: 'b moves' });
      expect(run).toMatchObject({ value: { readied: 'b moves' } });
      expect(ctx.value.space.areas).toEqual({});
    });
    await turn(async (ctx) => {
      const at = { x: 4, y: 0 };
      expect(await magic.release(ctx, 'b', { at })).toMatchObject({
        value: null,
      });
      const run = await magic.release(ctx, 'A', { at });
      expect(run).toMatchObject({ value: { area: 'slick:A' } });
    });
    for (let left = 9; left >= 0; left -= 1) {
      await turn(async (ctx) => {
        const at = { x: 1, y: 0 };
        const run = await magic.cast(
          ctx,
          'A',
          'garden',
          left === 0 ? { at } : {},
        );
        expect(run).toMatchObject({
          value: left > 0 ? { left, area: null } : { area: 'garden:A' },
        });
      });
      await turn();
    }
    expect(Object.keys(state().space.areas)).toContain('garden:A');
  });

  it('keeps a readied spell when it is not released', async () => {
    const { magic, turn } = await scene('A...b');
    await turn(async (ctx) => {
      await magic.ready(ctx, 'A', 'slick', { trigger: 'b moves' });
      const at = { x: 4, y: 0 };
      expect(await magic.release(ctx, 'A', { at })).toMatchObject({
        value: null,
      });
      expect(ctx.value.space.areas).toEqual({});
    });
  });

  it('leaves the spells alone out of a fight', async () => {
    const { magic, combat, state } = await scene('A.b', [15, 5]);
    const run = await combat.outside(
      Object.values(state().combatants),
      async (ctx) => {
        const cast = async (spell: string, request?: CastRequest) =>
          (await magic.magic.cast(ctx, 'A', spell, request)).status;
        return [
          // It ends the one before, bursts, strikes and sheds light.
          await cast('lamp', { targets: [] }),
          await cast('lamp', { targets: [] }),
          await cast('knife', { targets: ['b'], near: [] }),
          await cast('guide', { targets: ['b'], weapon: 'unarmed-strike' }),
          await cast('torch'),
        ];
      },
    );
    if (run.status === 'failure') throw new Error(run.reason.code);
    expect(run.value.value).toEqual(Array(5).fill('success'));
    expect(run.value.combatants[1].hitPoints.current).toBeLessThan(60);
  });

  it('has nothing to say out of a fight', async () => {
    const { magic, combat, state } = await scene('A.b', [1], willing);
    const run = await combat.outside(
      Object.values(state().combatants),
      async (ctx) => {
        const targets = ['b'];
        const casting = await magic.magic.cast(ctx, 'A', 'unravel', {
          targets,
        });
        const aimed = await magic.magic.cast(ctx, 'A', 'unravel', {
          aimedAt: 'fog:A',
        });
        // Who counters it is somewhere close.
        const target = [{ id: 'b', distance: 5 }];
        const slick = await magic.magic.cast(ctx, 'A', 'slick', {
          targets: target,
        });
        expect(slick).toMatchObject({ value: { counteredBy: 'b' } });
        return [casting.status, aimed.status];
      },
    );
    expect(run).toMatchObject({ value: { value: ['success', 'failure'] } });
  });
});

describe('what else a spell does on the map', () => {
  it('its light moves with who carries it, until a darkness', async () => {
    const { cast, turn, space, state, magic } = await scene(
      'Ab.......\n.........',
    );
    await turn(async (ctx) => {
      await cast(ctx, 'lamp', { on: 'b' });
      expect(await thrownBy(cast(ctx, 'fog', { on: 'b' }))).toContain(
        'carried by nobody',
      );
    }).catch(() => null);
    await turn(async (ctx) => {
      await cast(ctx, 'lamp', { on: 'b' });
    });
    const { zone } = state().space.areas['lamp:A'];
    await turn(async (ctx) => {
      await space.move(ctx, 'b', [at(1, 1), at(2, 1)]);
      expect(ctx.value.space.areas['lamp:A'].zone).toEqual({
        ...zone,
        origin: spot(2, 1),
      });
    });
    await turn(async (ctx) => {
      // The new one takes the place of the old one.
      await cast(ctx, 'lamp', { at: 'A' });
      expect(Object.keys(ctx.value.space.areas)).toEqual(['lamp:A']);
      expect(ctx.value.space.areas['lamp:A'].follows).toBeNull();
    });
    await turn();
    await turn(async (ctx) => {
      await cast(ctx, 'night', { at: 'A' });
      expect(Object.keys(ctx.value.space.areas)).toEqual(['night:A']);
      // Not even lit.
      await magic.magic.dismiss(ctx, 'A', 'night');
    });
  });

  it('a light shed in a magical darkness goes out', async () => {
    const { cast, turn, state } = await scene('A...b');
    await turn((ctx) => cast(ctx, 'night', { at: 'A' }));
    await turn();
    await turn((ctx) => cast(ctx, 'torch'));
    expect(
      state().combatants['A'].effects.some(({ id }) => id === 'torch'),
    ).toBe(false);
  });

  it('teleports where the caster sees', async () => {
    const { cast, magic, turn, state } = await scene('A.....b');
    await turn(async (ctx) => {
      const run = await magic.cast(ctx, 'A', 'hop', { at: at(5) });
      expect(codeOf(run)).toBe('combat.too-far');
      await cast(ctx, 'hop', { at: at(3) });
    });
    expect(state().space.tokens['A'].x).toBe(3);
  });

  it('bursts around its target', async () => {
    const { cast, turn, left } = await scene('A..bc_d');
    await turn((ctx) => cast(ctx, 'knife', { targets: ['b'] }));
    expect([left('b'), left('c'), left('d')]).toEqual([57, 58, 60]);
  });

  it('strikes with a weapon, as far as it reaches', async () => {
    const { cast, magic, turn, left } = await scene('Ab..c', [15]);
    await turn(async (ctx) => {
      const weapon = 'unarmed-strike';
      const far = { weapon, targets: ['c'] };
      const run = await magic.cast(ctx, 'A', 'guide', far);
      expect(codeOf(run)).toBe('combat.out-of-range');
      await cast(ctx, 'guide', { weapon, targets: ['b'] });
    });
    expect(left('b')).toBeLessThan(60);
  });

  it('is used again elsewhere, and leaves nothing more', async () => {
    const { cast, magic, turn, left } = await scene('A..b..c');
    await turn((ctx) => cast(ctx, 'bolts', { at: 'b' }));
    await turn();
    await turn();
    await turn(async (ctx) => {
      const run = await magic.again(ctx, 'A', 'bolts', {
        at: 'c',
        option: 'thick',
      });
      expect(run).toMatchObject({ value: { area: null, option: 'thick' } });
    });
    expect([left('b'), left('c')]).toEqual([58, 56]);
  });

  it('turns around its caster, and follows it', async () => {
    const { cast, magic, turn, space, state } = await scene(
      '.....\nA...b\n.....',
    );
    const zone = () => state().space.areas['wind:A'].zone;
    await turn((ctx) => cast(ctx, 'wind', { at: 'b' }));
    const first = zone();
    await turn();
    await turn(async (ctx) => {
      const run = await magic.move(ctx, 'A', 'wind', spot(0, 0));
      expect(run.status).toBe('success');
      expect(ctx.value.combatants['A'].budget.bonusAction).toBe(false);
      await space.move(ctx, 'A', [at(0, 2)]);
    });
    expect(zone()).toMatchObject({ direction: { x: 0, y: -1 } });
    expect(zone()).not.toEqual(first);
  });

  it('may count the caster too, in the middle', async () => {
    const { cast, turn, state } = await scene('Ab....c');
    await turn((ctx) => cast(ctx, 'ring'));
    const has = (id: string) =>
      state().combatants[id].effects.some((one) => one.id === 'ring');
    expect(['A', 'b', 'c'].map(has)).toEqual([true, true, false]);
  });

  it('burns around itself, and moves for free', async () => {
    const { cast, magic, turn, left, state } = await scene('A...b.');
    await turn((ctx) => cast(ctx, 'ember', { at: spot(3) }));
    expect(state().space.areas['ember:A'].beside).toMatchObject({ size: 15 });
    await turn();
    expect(left('b')).toBe(57);
    await turn(async (ctx) => {
      const run = await magic.move(ctx, 'A', 'ember', spot(4));
      expect(run.status).toBe('success');
      expect(ctx.value.combatants['A'].budget).toMatchObject({
        action: true,
        bonusAction: true,
      });
    });
    expect(left('b')).toBe(54);
  });

  it('holds only who stays inside, never the caster', async () => {
    const { cast, turn, space, state } = await scene('Ab...');
    await turn((ctx) => cast(ctx, 'net', { at: { x: 1, y: 0.5 } }));
    const held = (id: string) =>
      hasCondition(state().combatants[id], 'restrained');
    expect([held('A'), held('b')]).toEqual([false, true]);
    await turn(async (ctx) => {
      await space.teleport(ctx, 'b', at(4));
    });
    expect(held('b')).toBe(false);
  });

  it('has no side around a sphere', async () => {
    const { cast, turn, state } = await scene('A...b');
    await turn((ctx) => cast(ctx, 'ball2', { at: 'b' }));
    expect(state().space.areas['ball2:A'].beside).toBeNull();
  });

  it('may choose who is in it', async () => {
    const { cast, magic, turn } = await scene('Abcde');
    await turn(async (ctx) => {
      const run = await magic.cast(ctx, 'A', 'crowd', { at: 'b' });
      expect(codeOf(run)).toBe('combat.too-many-targets');
      const casting = await cast(ctx, 'crowd', { at: 'b', spared: ['c'] });
      expect(targetsOf(casting)).not.toContain('c');
    });
  });

  it('leaves its size to who has no room to grow', async () => {
    const { cast, turn, state } = await scene('###\n#A#\n###');
    await turn((ctx) => cast(ctx, 'grow', { targets: ['A'] }));
    const grown = state().combatants['A'].effects.find(
      ({ id }) => id === 'grow',
    );
    expect(grown?.modifiers).toEqual({});
  });

  it('is refused to who must have another size, without the room', async () => {
    const { magic, turn } = await scene('###\n#A#\n###');
    await turn(async (ctx) => {
      const targets = ['A'];
      expect(codeOf(await magic.cast(ctx, 'A', 'giant', { targets }))).toBe(
        'combat.no-room',
      );
    });
  });

  it('counts the cover of who is inside, at the end of its turn', async () => {
    const { cast, turn, left } = await scene('A_b', [5]);
    await turn((ctx) => cast(ctx, 'aura'));
    await turn();
    expect(left('b')).toBe(54);
  });
});

describe('the walls, the wards and the doors', () => {
  /** What a scene has in its only area. */
  const only = (state: SpaceState) => Object.values(state.space.areas)[0];

  it('a round wall burns inside or outside', async () => {
    const drawing = `A.........\n${'..........\n'.repeat(3)}....b....c`;
    const burnt = async (side?: 'inside' | 'outside' | 'left') => {
      const { cast, turn, left } = await scene(drawing);
      await turn((ctx) => cast(ctx, 'hoop', { at: spot(5, 4), side }));
      await turn();
      await turn();
      return [left('b'), left('c')];
    };
    expect(await burnt()).toEqual([50, 60]);
    expect(await burnt('inside')).toEqual([50, 60]);
    expect(await burnt('outside')).toEqual([60, 50]);
    expect(await thrownBy(burnt('left'))).toBe('This wall has no "left"');
  });

  it('a solid wall leaves everyone on the side it says', async () => {
    const drawing = 'A......\n.......\n...b...\n.......\n.......';
    const pushed = async (side?: 'left' | 'right' | 'inside') => {
      const { cast, turn, state } = await scene(drawing);
      const across = { at: spot(3, 0), toward: spot(3, 4) };
      await turn((ctx) => cast(ctx, 'rampart', { ...across, side }));
      return state().space.tokens['b'].x;
    };
    // Going down the map, the west is on the right.
    expect(await pushed('right')).toBe(2);
    expect(await pushed('left')).toBe(4);
    expect(await pushed()).not.toBe(3);
    expect(await thrownBy(pushed('inside'))).toContain('no "inside"');
  });

  it('a solid ring too, and a block pushes anywhere', async () => {
    const drawing = `A.......\n${'........\n'.repeat(3)}.......b\n........`;
    const pushed = async (side: 'inside' | 'outside') => {
      const { cast, turn, state } = await scene(drawing);
      const option = 'round';
      await turn((ctx) =>
        cast(ctx, 'rampart', { at: spot(4, 4), option, side }),
      );
      const { x, y } = state().space.tokens['b'];
      return Math.hypot(x - 4, y - 4);
    };
    expect(await pushed('inside')).toBeLessThan(2.5);
    expect(await pushed('outside')).toBeGreaterThan(3);
    const { cast, turn, state } = await scene('A..b.');
    await turn((ctx) =>
      cast(ctx, 'block', {
        at: { x: 3, y: 0.5 },
        side: 'left',
        toward: spot(4),
      }),
    );
    expect(state().space.tokens['b']).not.toMatchObject(at(3));
  });

  it('is broken by what names it, and only it', async () => {
    const { cast, magic, turn, state } = await scene('A.....\n......\n......');
    const across = { at: spot(3), toward: spot(3, 1) };
    await turn((ctx) => cast(ctx, 'rampart', across));
    const [wall] = Object.keys(state().space.areas);
    await turn(async (ctx) => {
      const { outcomes } = await cast(ctx, 'crush', { aimedAt: wall });
      expect(outcomes).toMatchObject([{ id: wall, affected: true }]);
    });
    expect(state().space.areas).toEqual({});
    await turn((ctx) => cast(ctx, 'block', { at: spot(3) }));
    const [block] = Object.keys(state().space.areas);
    await turn(async (ctx) => {
      const run = await magic.cast(ctx, 'A', 'crush', { aimedAt: block });
      expect(codeOf(run)).toBe('combat.no-effect');
    });
  });

  it('stops the lesser spells that come from outside', async () => {
    const { cast, magic, turn, state, left } = await scene('b..A', [15, 4, 15]);
    // It stays around where its caster was.
    await turn((ctx) => cast(ctx, 'globe'));
    expect(only(state())).toMatchObject({
      zone: { shape: 'square', size: 15 },
      shields: 0,
      anchors: 'both',
      drifts: 10,
    });
    await turn(async (ctx) => {
      const run = await magic.cast(ctx, 'b', 'bolt', { targets: ['A'] });
      expect(run).toMatchObject({ value: { outcomes: [{ affected: false }] } });
    });
    expect(left('A')).toBe(60);
  });

  it('asks for the types that it acts on', async () => {
    const { cast, turn, state, left } = await scene('A..b');
    const place = { at: spot(3) };
    const circle = (types?: MapCastRequest['types']) =>
      turn((ctx) => cast(ctx, 'circle', { ...place, types }));
    expect(await thrownBy(circle())).toContain('needs the types');
    expect(await thrownBy(circle([]))).toContain('needs the types');
    const useless = turn((ctx) =>
      cast(ctx, 'fog', { ...place, types: ['fiend'] }),
    );
    expect(await thrownBy(useless)).toContain('does not choose');
    await circle(['fiend']);
    expect(only(state()).types).toEqual(['fiend']);
    expect(left('b')).toBe(60);
    await turn();
    await circle(['fiend', 'humanoid']);
    expect(left('b')).toBe(57);
  });

  it('bars the types it says, which charm nobody inside', async () => {
    const { cast, turn, state } = await scene('A..b');
    await turn((ctx) => cast(ctx, 'shelter', { types: ['fiend'] }));
    const area = only(state());
    expect(area.bars).toEqual({ types: ['fiend'] });
    expect(area.types ?? null).toBeNull();
    const { effects } = state().combatants['A'];
    const ward = effects.find(({ modifiers }) => modifiers.wardsFrom);
    expect(ward?.modifiers.wardsFrom).toEqual({
      types: ['fiend'],
      conditions: ['charmed', 'frightened'],
    });
    await turn();
    await turn((ctx) => cast(ctx, 'tomb', { at: spot(3) }));
    expect(only(state()).bars).toEqual({ types: ['undead'] });
  });

  it('vanishes once it has dealt its worth', async () => {
    const { cast, turn, state, left } = await scene('A....\n...b.', [
      ...[20, 5, 5], // it saves first
    ]);
    await turn((ctx) => cast(ctx, 'guards', { at: spot(3, 1) }));
    await turn();
    expect([left('b'), only(state()).data['dealt']]).toEqual([60, 0]);
    await turn();
    await turn();
    expect([left('b'), only(state()).data['dealt']]).toEqual([56, 4]);
    await turn();
    await turn();
    expect([left('b'), state().space.areas]).toEqual([52, {}]);
  });

  it('holds one at a time', async () => {
    const { cast, space, turn, left } = await scene('A....\n..b..\n....c');
    await turn((ctx) => cast(ctx, 'clutch', { at: spot(2, 0) }));
    expect(left('b')).toBe(58);
    await turn();
    await turn(async (ctx) => {
      await space.move(ctx, 'c', [at(3, 1)]);
    });
    expect([left('b'), left('c')]).toEqual([58, 60]);
  });

  it('tells what it is inside to what reads it', async () => {
    const { cast, turn, state } = await scene('Ab');
    await turn((ctx) => cast(ctx, 'aria', { slot: 'spell-slot:3' }));
    const inside = state().combatants['b'].effects[0];
    expect(inside.data).toMatchObject({ spell: 'aria', level: 3, times: 2 });
  });

  it('takes someone along, even where it does not see', async () => {
    const { cast, magic, turn, state } = await scene('Ab.c#.....');
    await turn(async (ctx) => {
      const refused = async (along: string[]) =>
        codeOf(await magic.cast(ctx, 'A', 'door', { at: spot(7), along }));
      expect(await refused(['b', 'c'])).toBe('combat.too-many-targets');
      expect(await refused(['c'])).toBe('combat.out-of-range');
      await cast(ctx, 'door', { at: spot(7), along: ['b'] });
    });
    const { A, b } = state().space.tokens;
    expect(A).toMatchObject(at(7));
    expect(Math.abs(b.x - 7)).toBe(1);
  });

  it('hurts them all where there is no room', async () => {
    const { cast, turn, state, left } = await scene('Ab.c');
    await turn((ctx) => cast(ctx, 'door', { at: 'c', along: ['b'] }));
    expect([left('A'), left('b'), left('c')]).toEqual([56, 56, 60]);
    expect(state().space.tokens['A']).toMatchObject(at(0));
  });
});

describe('the mightiest areas', () => {
  const only = (state: SpaceState) => Object.values(state.space.areas)[0];

  it('strikes once who is in several of them', async () => {
    const { cast, turn, left } = await scene('A.....b...c....d....', [5, 5]);
    await turn(async (ctx) => {
      const casting = await cast(ctx, 'swarm', {
        ...{ at: spot(6), also: [spot(7), 'c'] },
      });
      expect(casting.zones).toHaveLength(3);
      expect(targetsOf(casting)).toEqual(['b', 'c']);
    });
    expect([left('b'), left('c'), left('d')]).toEqual([50, 50, 60]);
  });

  it('counts its areas, and may want them together', async () => {
    const hail = async (...xs: number[]) => {
      const { cast, turn, left } = await scene('A..b....c........');
      const [spotted, ...also] = xs.map((x) => ({ x, y: 0.5 }));
      const toward = { x: 30, y: 0.5 };
      await turn((ctx) => cast(ctx, 'hail', { at: spotted, also, toward }));
      return [left('b'), left('c')];
    };
    // In any order.
    expect(await hail(3, 7, 5)).toEqual([54, 54]);
    expect(await thrownBy(hail(3, 5, 7, 9))).toContain('too-many-targets');
    expect(await thrownBy(hail(3, 8))).toContain('do not touch');
  });

  it('a cage leaves out who is across its border, and holds the others', async () => {
    const { cast, turn, state, space } = await scene(
      'A......\n.......\n...b...\n.......\n.......',
      [5],
    );
    await turn(async (ctx) => {
      await cast(ctx, 'prison', { at: 'b' });
      expect(only(ctx.value)).toMatchObject({
        closed: 'cage',
        escape: { ability: 'charisma', difficulty: 13 },
        zone: { shape: 'cube', size: 15, origin: { x: 2, y: 2.5 } },
      });
    });
    await turn(async (ctx) => {
      await space.move(ctx, 'b', [at(4, 2)]);
      const moved = await space.move(ctx, 'b', [at(5, 2)]);
      expect(moved.refusal).not.toBeNull();
      await space.teleport(ctx, 'b', at(6, 2));
    });
    expect(state().space.tokens['b'].x).toBe(4);
  });

  it('appears nowhere but where there is nobody', async () => {
    const { cast, turn } = await scene('A...b......');
    await turn(async (ctx) => {
      expect((await cast(ctx, 'manor', { at: 'b' })).area).toBeNull();
    });
    await turn();
    await turn(async (ctx) => {
      expect((await cast(ctx, 'manor', { at: spot(8) })).area).not.toBeNull();
      expect(only(ctx.value).steady).toBe(true);
    });
  });

  it('a field lets no spell through', async () => {
    const { cast, magic, turn, state, left } = await scene('A.....b');
    await turn((ctx) => cast(ctx, 'nullify'));
    expect(only(state())).toMatchObject({ id: 'nullify', quells: true });
    await turn(async (ctx) => {
      await magic.cast(ctx, 'b', 'ball', { at: 'A' }).catch(() => null);
    });
    expect(left('A')).toBe(60);
  });

  it('a wave carries those it hurts', async () => {
    const { cast, turn, state, left } = await scene(
      `A...b.......\n${'............\n'.repeat(5)}`,
      [5],
    );
    await turn((ctx) =>
      cast(ctx, 'surge', { at: { x: 4.5, y: 0 }, toward: spot(4, 5) }),
    );
    expect(left('b')).toBe(54);
    expect(only(state())).toMatchObject({ carries: true, sinks: 5 });
    await turn();
    await turn();
    expect(state().space.tokens['b'].x).toBe(6);
  });

  it('a storm changes every round, and spares some', async () => {
    const asked: string[] = [];
    const { cast, turn, state, left } = await scene(
      'A.........b.c',
      [],
      (kind, question) => {
        asked.push(kind);
        const { options = [] } = question as { options?: string[] };
        return (kind === 'choice' ? [options[1]] : null) as never;
      },
    );
    await turn((ctx) => cast(ctx, 'tempest', { at: spot(11), favored: ['c'] }));
    expect(state().combatants['c'].hitPoints.temporary).toBe(7);
    expect(left('b')).toBe(59);
    const lap = async () => {
      for (let turns = 0; turns < 3; turns += 1) await turn();
      return [left('b'), left('c')];
    };
    // Both end their turns there: one burns, the other is spared again.
    expect(await lap()).toEqual([56, 60]);
    expect(await lap()).toEqual([55, 57]);
    expect(asked).toEqual(['choice']);
    expect(await lap()).toEqual([51, 57]);
    expect(only(state()).terrain).toMatchObject({ difficult: true });
    expect(state().combatants['b'].effects).toHaveLength(1);
    // The last round goes on.
    expect(await lap()).toEqual([47, 57]);
  });

  it('a storm may strike nobody', async () => {
    const { cast, turn, left } = await scene('A.........b.c');
    await turn((ctx) => cast(ctx, 'tempest', { at: spot(11) }));
    for (let turns = 0; turns < 6; turns += 1) await turn();
    expect([left('b'), left('c')]).toEqual([55, 55]);
  });

  it('acts at the end of the turns of its caster', async () => {
    const { cast, turn, left } = await scene('A....._b');
    await turn((ctx) => cast(ctx, 'pulse', { at: spot(5) }));
    expect(left('b')).toBe(56);
    await turn();
    await turn();
    expect(left('b')).toBe(52);
  });

  it('bursts when it ends, the harder the longer it has lasted', async () => {
    const { cast, magic, turn, state, left } = await scene('A.......b', [
      ...[1, 2, 3, 4, 5],
    ]);
    await turn((ctx) => cast(ctx, 'bead', { at: 'b' }));
    await turn();
    await turn();
    expect([left('b'), only(state()).data['bursts']]).toEqual([60, 2]);
    await turn();
    await turn((ctx) => magic.dismiss(ctx, 'A', 'bead'));
    expect(left('b')).toBe(48);
    const soon = await scene('A.......b', [1, 2, 5]);
    await soon.turn(async (ctx) => {
      await soon.cast(ctx, 'bead', { at: 'b' });
      await soon.magic.dismiss(ctx, 'A', 'bead');
    });
    expect(soon.left('b')).toBe(55);
    const light = await scene('A.......b', [1, 2, 5]);
    await light.turn(async (ctx) => {
      await light.cast(ctx, 'bead', { at: 'b', option: 'light' });
      await light.magic.dismiss(ctx, 'A', 'bead');
    });
    expect(light.left('b')).toBe(57);
    expect(state().space.areas).toEqual({});
  });

  it('waits for what sets it off, then goes on or not', async () => {
    const { cast, magic, turn, state, left } = await scene('A......b');
    let key = '';
    const trigger = (ctx: Ctx) => magic.trigger(ctx, key);
    await turn(async (ctx) => {
      key = (await cast(ctx, 'rune', { at: 'b' })).area as string;
    });
    await turn();
    expect(left('b')).toBe(60);
    await turn(async (ctx) => {
      const run = await trigger(ctx);
      expect(run).toMatchObject({ value: [{ id: 'b', affected: true }] });
    });
    expect(only(state())).toMatchObject({ light: 'dim', met: ['b'] });
    expect(left('b')).toBe(55);
    await turn();
    expect(left('b')).toBe(50);
    expect(await thrownBy(turn(trigger))).toContain('waits for nothing');
    const other = await scene('A......b');
    await other.turn(async (ctx) => {
      const { area } = await other.cast(ctx, 'trap', { at: 'b' });
      await other.magic.trigger(ctx, area as string);
    });
    expect([other.left('b'), other.state().space.areas]).toEqual([55, {}]);
    const calm = await scene('A......b');
    await calm.turn(async (ctx) => {
      const { area } = await calm.cast(ctx, 'lustre', { at: 'b' });
      await calm.magic.trigger(ctx, area as string);
    });
    expect(only(calm.state()).light).not.toBe('dim');
  });

  it('goes through the layers of a wall, as long as they are there', async () => {
    const row = (...xs: number[]) => xs.map((x) => at(x, 2));
    const { cast, magic, space, turn, state, left } = await scene(
      `${'............\n'.repeat(2)}A.........b.${'\n............'.repeat(3)}`,
    );
    const walk = (...xs: number[]) =>
      turn(async (ctx) => {
        const { refusal } = await space.move(ctx, 'b', row(...xs));
        expect(refusal).toBeNull();
      });
    await turn((ctx) =>
      cast(ctx, 'veil', { at: { x: 6.5, y: 0 }, toward: { x: 6.5, y: 6 } }),
    );
    expect(Object.keys(state().space.areas)).toEqual(['veil:A', 'veil:near:A']);
    // Close to it, then through it, twice.
    await walk(9);
    expect(left('b')).toBe(59);
    await turn(async (ctx) => {
      const peeled = await magic.peel(ctx, 'veil:A');
      expect(peeled).toMatchObject({ value: 'red' });
    });
    await walk(8, 7, 6);
    expect(left('b')).toBe(17);
    await turn(async (ctx) => {
      await magic.peel(ctx, 'veil:A');
      await magic.peel(ctx, 'veil:A');
      expect(ctx.value.space.areas).toEqual({});
    });
    expect(
      await thrownBy(
        turn(async (ctx) => {
          const { area } = await magic
            .produce(ctx, 'b', 'fog', { at: spot(9) })
            .then((run) => (run.status === 'success' ? run.value : never()));
          await magic.peel(ctx, area as string);
        }),
      ),
    ).toContain('has no layers');
  });

  it('kills before the last layer, and surrounds round walls', async () => {
    const { cast, space, turn, state } = await scene(
      `${'............\n'.repeat(5)}A....b......${'\n............'.repeat(5)}`,
    );
    await turn(async (ctx) => {
      await cast(ctx, 'veil', { at: spot(6, 5), option: 'round' });
      const { zone } = Object.values(ctx.value.space.areas)[1];
      expect(zone).toMatchObject({ shape: 'cylinder', radius: 30 });
    });
    await turn(async (ctx) => {
      await space.move(ctx, 'b', [at(4, 5), at(3, 5), at(2, 5)]);
    });
    expect(state().combatants['b'].hitPoints.current).toBe(0);
    const other = await scene('A......b');
    expect(
      await thrownBy(
        other.turn((ctx) =>
          other.cast(ctx, 'veil', { at: spot(6), option: 'disc' }),
        ),
      ),
    ).toContain('Only a wall');
  });

  it('makes those there fall upward, and down when it ends', async () => {
    const { cast, magic, space, turn, state, left } = await scene(
      'A......bc.....d',
      [5, 15, 5, 1, 1, 1, 1, 1, 1],
    );
    const height = (id: string) => state().space.tokens[id].elevation;
    await turn((ctx) => cast(ctx, 'upend', { at: spot(8) }));
    expect([height('b'), height('c')]).toEqual([35, 0]);
    await turn();
    await turn();
    await turn(async (ctx) => {
      const path = [13, 12, 11, 10, 9].map((x) => at(x));
      const { refusal } = await space.move(ctx, 'd', path);
      expect(refusal).toMatchObject({ code: 'combat.blocked' });
    });
    expect(height('d')).toBe(35);
    await turn(async (ctx) => {
      await magic.dismiss(ctx, 'A', 'upend');
    });
    expect([height('b'), height('c'), height('d')]).toEqual([0, 0, 0]);
    expect(left('b')).toBeLessThan(60);
    expect(left('c')).toBe(60);
  });

  it('leaves in the air who flies when it ends', async () => {
    const { cast, combat, magic, turn, state, left } = await scene(
      'A......b',
      [5],
    );
    await turn((ctx) => cast(ctx, 'upend', { at: 'b' }));
    await turn(async (ctx) => {
      const modifiers = { speeds: { fly: 30 } };
      combat.apply(ctx, 'b', { id: 'wings', modifiers });
      await magic.dismiss(ctx, 'A', 'upend');
    });
    expect([state().space.tokens['b'].elevation, left('b')]).toEqual([35, 60]);
  });

  it('lifts nobody out of what is no column', async () => {
    const { cast, turn, state } = await scene('A......b');
    await turn((ctx) => cast(ctx, 'float', { at: 'b' }));
    expect(state().space.tokens['b'].elevation).toBe(0);
  });

  it('surrounds a wall, no farther than what is behind it', async () => {
    const around = async (drawing: string) => {
      const { cast, turn, state } = await scene(drawing);
      await turn((ctx) =>
        cast(ctx, 'veil', { at: { x: 6, y: 0.5 }, toward: { x: 12, y: 0.5 } }),
      );
      const { zone } = Object.values(state().space.areas)[1];
      return zone.shape === 'line' ? [zone.origin.x, zone.length] : null;
    };
    expect(await around('A..............')).toEqual([2, 70]);
    expect(await around('..#......A.....')).toEqual([3, 65]);
  });

  it('ends a spell where there is no map too', async () => {
    const { combat, magic, state, turn, cast } = await scene('A......b');
    await turn((ctx) => cast(ctx, 'torch'));
    const torch = state().combatants['A'];
    expect(torch.effects).toHaveLength(1);
    const run = await combat.outside([torch], (ctx) =>
      magic.dismiss(ctx as never, 'A', 'torch'),
    );
    expect(run).toMatchObject({ value: { combatants: [{ effects: [] }] } });
  });

  it('takes effect without being cast', async () => {
    const { magic, turn, left, state } = await scene('A......b', [5]);
    await turn(async (ctx) => {
      await magic.produce(ctx, 'A', 'ball', { at: 'b', level: 2 });
      await magic.produce(ctx, 'A', 'vigor');
    });
    expect(left('b')).toBe(52);
    expect(state().combatants['A']).toMatchObject({
      hitPoints: { temporary: 5 },
    });
    expect(
      resourceLeft(state().combatants['A'].resources, 'spell-slot:1'),
    ).toBe(4);
  });
});
