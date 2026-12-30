import type { Creature } from '@fdw-dnd5/character';
import {
  Combat,
  addCondition,
  createCombatant,
  revive,
  takeDamage,
  type CombatRefusal,
  type CombatantInput,
  type Context,
} from '@fdw-dnd5/combat';
import {
  createEffect,
  hasCondition,
  type Decide,
  type Modifiers,
} from '@fdw-dnd5/effects';
import { createGear, type Weapon } from '@fdw-dnd5/equipment';
import { defineOrders } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';
import { parseGrid, type Cell, type Point } from '@fdw-tgk/grid';
import {
  Space,
  aim,
  areaOf,
  canPass,
  closestPlace,
  coverFrom,
  coverSituation,
  createBattlefield,
  creaturesIn,
  distanceBetween,
  findRoute,
  fitAt,
  isShaded,
  isFree,
  lightAt,
  occupantsAt,
  perceives,
  sees,
  sightSituation,
  squaresIn,
  squaresInReach,
  squaresOf,
  stepTo,
  tokenOf,
  viewOf,
  watchersOf,
  type Battlefield,
  type Opportunity,
  type Place,
  type SpaceState,
  type Terrain,
  type Zone,
} from '../index.js';

const LEGEND: Record<string, Terrain> = {
  '#': { solid: true },
  '~': { difficult: true },
  '|': { opaque: true },
  _: { cover: 'half' },
  '=': { cover: 'three-quarters' },
  '%': { obscured: 'heavily' },
  ':': { obscured: 'lightly' },
  '-': { opening: 'tiny' },
};

const weapon = (id: string, more: Partial<Weapon> = {}): Weapon => ({
  id,
  category: 'martial',
  ranged: false,
  damage: '1d8',
  damageType: 'slashing',
  properties: [],
  ...more,
});
const range = { normal: 80, long: 320 };
const gear = createGear({
  weapons: [
    weapon('sword'),
    weapon('pike', { properties: ['reach'] }),
    weapon('bow', { ranged: true, range }),
    weapon('axe', { mastery: 'cleave' }),
    weapon('hammer', { mastery: 'push' }),
  ],
  training: {
    armor: [],
    weapons: ['martial'],
    masteries: ['axe', 'hammer'],
  },
});

type Setup = Partial<
  Omit<CombatantInput, 'creature'> &
    Pick<Creature, 'size' | 'senses' | 'skills'> & {
      side: string | null;
      elevation: number;
    }
>;

/** The heroes are the capital letters; each letter is a creature. */
const sideOf = (id: string) => (id === id.toUpperCase() ? 'heroes' : 'foes');

function combatantOf(id: string, setup: Setup = {}) {
  const { size, senses, skills = {}, ...rest } = setup;
  return createCombatant({
    creature: {
      id,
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
      skills,
      ...(size && { size }),
      ...(senses && { senses }),
    },
    gear,
    hitPoints: 40,
    wielded: ['sword'],
    ...rest,
  });
}

/** A fight drawn on a map: the creatures play in the order of `setups`. */
async function fight(
  drawing: string,
  setups: Record<string, Setup> = {},
  {
    dice = [],
    decide,
    opportunity,
    ...more
  }: Partial<Pick<Battlefield, 'ambient' | 'lights'>> & {
    dice?: number[];
    decide?: Decide;
    opportunity?: Opportunity;
  } = {},
) {
  const { grid, marks } = parseGrid(drawing, LEGEND);
  // Those of the setups, then A, then the rest of the drawing.
  const drawn = Object.keys(marks).sort();
  const ids = [...new Set([...Object.keys(setups), ...drawn])];
  const tokens = Object.fromEntries(
    ids.map((id) => {
      const { riding, side = sideOf(id), elevation = 0 } = setups[id] ?? {};
      const cell = marks[id]?.[0] ?? marks[riding?.mount ?? '']?.[0];
      return [id, { ...cell, side, elevation }];
    }),
  );
  const combat = new Combat<SpaceState>(
    loadedRoller([...ids.map((_, index) => 20 - index), ...dice]),
    { decide },
  );
  const space = new Space(combat, { opportunity });
  const { state } = await space.begin(
    ids.map((id) => combatantOf(id, setups[id])),
    createBattlefield({ grid, tokens, ...more }),
  );
  return { combat, space, state };
}

const { act } = defineOrders(['act']);
const yes: Decide = () => true as never;

/** Plays one turn, and gives what it leaves. */
async function play<T>(
  { combat, state }: Awaited<ReturnType<typeof fight>>,
  fn: (ctx: Context<SpaceState>) => T | Promise<T>,
): Promise<{ state: SpaceState; value: T }> {
  let value: T | undefined;
  combat.turn.actions.use({
    label: 'Act',
    source: 'test',
    order: act,
    middleware: async (ctx) => {
      value = await fn(ctx);
      await ctx.next();
    },
  });
  const run = await combat.turn.run({ ...state, events: [] });
  combat.turn.removeBySource('test');
  if (run.status === 'failure') throw new Error(run.reason.code);
  return { state: run.value, value: value as T };
}

const at = (x: number, y: number, elevation = 0): Place => ({
  x,
  y,
  elevation,
});
const spot = (state: SpaceState, id: string) => {
  const { x, y, elevation } = tokenOf(state, id);
  return at(x, y, elevation);
};
const names = (cells: Cell[]) => cells.map(({ x, y }) => `${x},${y}`);
const refusalOf = (run: {
  status: string;
  reason?: CombatRefusal;
}): string | undefined => run.reason?.code;

describe('the space of a creature', () => {
  it('grows with its size', () => {
    const sizes = [
      'tiny',
      'small',
      'medium',
      'large',
      'huge',
      'gargantuan',
    ] as const;
    expect(sizes.map((size) => squaresOf({ size }))).toEqual([
      1, 1, 1, 2, 3, 4,
    ]);
  });

  it('is measured from its closest square, in height too', async () => {
    const { state } = await fight('A....b\n......\n......', {
      A: { size: 'large' },
      b: {},
    });
    expect(distanceBetween(state, 'A', 'b')).toBe(20);
    expect(distanceBetween(state, 'b', 'A', at(2, 2))).toBe(5);
    // Above a creature of 10 feet, then farther up than aside.
    expect(distanceBetween(state, 'b', 'A', at(1, 0, 5))).toBe(0);
    expect(distanceBetween(state, 'b', 'A', at(1, 0, 10))).toBe(5);
    expect(distanceBetween(state, 'b', 'A', at(5, 0, 40))).toBe(35);
    expect(distanceBetween(state, 'A', 'b', at(0, 0, 40))).toBe(40);
  });

  it('is squeezed by what is made for one size smaller', async () => {
    const { state } = await fight('##..#\n....-\n##..#\n#####');
    const { space } = state;
    const free = { narrow: false, parts: null };
    expect(fitAt(space, 'large', { x: 2, y: 0 })).toEqual(free);
    expect(fitAt(space, 'large', { x: 0, y: 0 })).toEqual({
      narrow: true,
      parts: [at(0, 1), at(1, 1)].map(({ x, y }) => ({ x, y })),
    });
    expect(fitAt(space, 'huge', { x: 0, y: 0 })).toBeNull();
    expect(fitAt(space, 'medium', { x: 0, y: 0 })).toBeNull();
    expect(fitAt(space, 'medium', { x: 5, y: 0 })).toBeNull();
    expect(fitAt(space, 'tiny', { x: 4, y: 1 })).toEqual(free);
    expect(fitAt(space, 'small', { x: 4, y: 1 })?.narrow).toBe(true);
    expect(fitAt(space, 'medium', { x: 4, y: 1 })).toBeNull();
    const split = await fight('.#\n#.');
    expect(fitAt(split.state.space, 'large', { x: 0, y: 0 })).toBeNull();
  });

  it('has room for four tiny creatures', async () => {
    const tiny = { size: 'tiny', side: 'foes' } as const;
    const { state } = await fight('abcde.M', {
      a: tiny,
      b: tiny,
      c: tiny,
      d: tiny,
      e: tiny,
    });
    const crowded = {
      ...state,
      space: {
        ...state.space,
        tokens: Object.fromEntries(
          Object.entries(state.space.tokens).map(([id, token]) => [
            id,
            ['a', 'b', 'c'].includes(id) ? { ...token, x: 0 } : token,
          ]),
        ),
      },
    };
    expect(isFree(crowded, 'd', at(0, 0))).toBe(true);
    expect(isFree(crowded, 'M', at(0, 0))).toBe(false);
    expect(isFree(crowded, 'd', at(6, 0))).toBe(false);
    const full = structuredClone(crowded);
    full.space.tokens['d'].x = 0;
    expect(occupantsAt(full, 'e', at(0, 0))).toHaveLength(4);
  });

  it('starts somewhere possible', async () => {
    await expect(fight('A#', { A: { size: 'large' } })).rejects.toThrow(
      '"A" cannot be at (0,0)',
    );
    const { state, space, combat } = await fight('A.');
    expect(() => tokenOf(state, 'B')).toThrow('"B" is not in the fight');
    await expect(
      new Space(new Combat<SpaceState>(loadedRoller([1]))).begin(
        [combatantOf('B')],
        state.space,
      ),
    ).rejects.toThrow('"B" is not on the map');
    expect(space.combat).toBe(combat);
    const { grid } = state.space;
    expect(() =>
      createBattlefield({ grid, tokens: { A: at(0, 0, 3) } }),
    ).toThrow('Invalid elevation: 3');
    expect(createBattlefield({ grid, tokens: { A: { x: 0, y: 0 } } })).toEqual({
      grid,
      tokens: { A: { x: 0, y: 0, elevation: 0, side: null } },
      areas: {},
      ambient: 'bright',
      lights: {},
    });
  });
});

describe('a route', () => {
  it('goes around walls and enemies, not across a corner', async () => {
    const { state } = await fight('A#.\n..b\n...');
    expect(findRoute(state, 'A', { x: 2, y: 0 })).toBeNull();
    expect(findRoute(state, 'A', { x: 1, y: 1 })).toEqual({
      path: [at(0, 1), at(1, 1)],
      feet: 10,
    });
    expect(findRoute(state, 'A', { x: 2, y: 1 })).toBeNull();
  });

  it('passes through some creatures, at a price', async () => {
    const pass = async (setup: Setup, fn = (state: SpaceState) => state) => {
      const { state } = await fight('A.b.', { A: {}, b: setup });
      const ready = fn(state);
      const route = findRoute(ready, 'A', { x: 3, y: 0 });
      expect(canPass(ready, 'A', 'b')).toBe(route !== null);
      return route?.feet ?? null;
    };
    expect(await pass({})).toBeNull();
    expect(await pass({ side: null })).toBeNull();
    expect(await pass({ side: 'heroes' })).toBe(15);
    expect(await pass({ size: 'tiny' })).toBe(15);
    expect(
      await pass({}, (state) => ({
        ...state,
        combatants: {
          ...state.combatants,
          b: addCondition(state.combatants['b'], { condition: 'stunned' }),
        },
      })),
    ).toBe(20);
    const { state } = await fight('A..b..\n......\n......', {
      b: { size: 'huge' },
    });
    expect(canPass(state, 'A', 'b')).toBe(true);
    expect(findRoute(state, 'A', { x: 4, y: 1 })).toBeNull();
  });

  it('avoids a difficult terrain, unless it flies', async () => {
    const { state } = await fight('A~.\n...', { A: { speeds: { fly: 30 } } });
    const to = { x: 2, y: 0 };
    expect(findRoute(state, 'A', to)?.path).toEqual([at(1, 1), at(2, 0)]);
    expect(stepTo(state, 'A', at(0, 0), at(1, 0))).toEqual({
      refusal: null,
      difficult: true,
    });
    const fly = { movement: 'fly' } as const;
    expect(findRoute(state, 'A', to, fly)?.path).toEqual([at(1, 0), at(2, 0)]);
    expect(() => stepTo(state, 'A', at(0, 0), at(2, 0))).toThrow(
      '(2,0) is not next to (0,0)',
    );
    expect(() => stepTo(state, 'A', at(0, 0), at(0, 0, 10))).toThrow(
      '(0,0) is not next to (0,0)',
    );
  });

  it('squeezes a large creature through a corridor', async () => {
    const { state } = await fight(
      `
        A..#####
        ........
        ...#####
      `,
      { A: { size: 'large' } },
    );
    // Into the corridor, each square is a difficult terrain.
    expect(findRoute(state, 'A', { x: 4, y: 0 })?.feet).toBe(5 + 3 * 10);
    const wall = await fight('A.#..\n..#..', { A: { size: 'large' } });
    expect(findRoute(wall.state, 'A', { x: 3, y: 0 })).toBeNull();
    const corner = await fight('A.#.\n....\n....\n....', {
      A: { size: 'large' },
    });
    const across = stepTo(corner.state, 'A', at(0, 0), at(1, 1));
    expect(across.refusal?.code).toBe('combat.blocked');
  });

  it('gives the squares in reach, where it may stay', async () => {
    const { state } = await fight('AB~..', { A: { speed: 20 }, B: {} });
    expect(squaresInReach(state, 'A')).toEqual([
      { cell: { x: 0, y: 0 }, feet: 0 },
      { cell: { x: 2, y: 0 }, feet: 15 },
      { cell: { x: 3, y: 0 }, feet: 20 },
    ]);
  });
});

describe('a move', () => {
  it('follows a path and pays for it', async () => {
    const game = await fight('A.~..');
    const { state, value } = await play(game, (ctx) =>
      game.space.move(ctx, 'A', [at(1, 0), at(2, 0), at(3, 0)]),
    );
    expect(value.refusal).toBeNull();
    expect(value.path).toHaveLength(3);
    expect(spot(state, 'A')).toEqual(at(3, 0));
    expect(state.combatants['A'].budget.moved).toBe(20);
  });

  it('does not start when it cannot end', async () => {
    const game = await fight('A.b.....#', {}, { decide: yes });
    const codes = async (id: string, path: Place[], options = {}) => {
      const { state, value } = await play(game, (ctx) =>
        game.space.move(ctx, id, path, options),
      );
      expect(state.space).toEqual(game.state.space);
      expect(value.path).toEqual([]);
      expect(value.attacks).toEqual([]);
      return value.refusal?.code;
    };
    expect(await codes('A', [])).toBeUndefined();
    expect(await codes('A', [at(1, 0), at(2, 0)])).toBe('combat.occupied');
    expect(await codes('b', [at(3, 0)])).toBe('combat.not-its-turn');
    expect(await codes('A', [at(0, 1)])).toBe('combat.blocked');
    expect(await codes('A', [at(1, 0)], { movement: 'fly' })).toBe(
      'combat.no-speed',
    );
    const back = [at(1, 0), at(0, 0)];
    expect(await codes('A', [...back, ...back, ...back, at(1, 0)])).toBe(
      'combat.no-movement',
    );
  });

  it('does not end in the space of an ally', async () => {
    const game = await fight('AB.');
    const { value } = await play(game, (ctx) =>
      game.space.move(ctx, 'A', [at(1, 0)]),
    );
    expect(value.refusal).toEqual({
      code: 'combat.occupied',
      detail: { by: 'B' },
    });
  });

  it('climbs and dives by 5 feet', async () => {
    const game = await fight('A..', { A: { speeds: { fly: 30 } } });
    const { state, value } = await play(game, (ctx) =>
      game.space.move(ctx, 'A', [at(1, 0, 5), at(1, 0, 10)], {
        movement: 'fly',
      }),
    );
    expect(value.refusal).toBeNull();
    expect(spot(state, 'A')).toEqual(at(1, 0, 10));
  });

  it('is struck when it leaves a reach, and stops if it falls', async () => {
    const asked: unknown[] = [];
    const decide: Decide = (_, question) => {
      asked.push(question.creature);
      return true as never;
    };
    const setups = {
      A: { hitPoints: 4 },
      b: {},
      C: {},
      d: { wielded: ['pike'], side: 'foes' },
    };
    const game = await fight('dA...\n.b...\nC....', setups, {
      dice: [15],
      decide,
    });
    const path = [at(2, 0), at(3, 0), at(4, 0)];
    const { state, value } = await play(game, (ctx) =>
      game.space.move(ctx, 'A', path),
    );
    // At (2,0), b still reaches it, but not d with its hands.
    expect(asked).toEqual(['d']);
    expect(value.path).toEqual([]);
    expect(value.attacks).toHaveLength(1);
    expect(value.refusal?.code).toBe('combat.dead');
    expect(spot(state, 'A')).toEqual(at(1, 0));
  });

  it('is struck by the weapon the game chooses', async () => {
    const used: string[][] = [];
    const game = await fight(
      'bA..',
      { A: {}, b: {} },
      {
        dice: [2],
        decide: yes,
        opportunity: (weapons) => {
          used.push(weapons.map(({ id }) => id));
          return weapons[1];
        },
      },
    );
    const { value } = await play(game, (ctx) =>
      game.space.move(ctx, 'A', [at(2, 0)]),
    );
    expect(used).toEqual([['sword', 'unarmed-strike']]);
    expect(value.attacks[0].request.weapon).toBe('unarmed-strike');
    expect(value.path).toHaveLength(1);
  });

  it('stops when an opportunity attack pushes it', async () => {
    const game = await fight(
      'bA....',
      { A: {}, b: { wielded: ['hammer'] } },
      { dice: [15, 5], decide: yes },
    );
    const { state, value } = await play(game, (ctx) =>
      game.space.move(ctx, 'A', [at(2, 0)]),
    );
    expect(value.refusal).toEqual({
      code: 'combat.prevented',
      detail: { by: 'b' },
    });
    expect(spot(state, 'A')).toEqual(at(3, 0));
  });

  it('knocks prone who ends its turn in the space of another', async () => {
    const end = async (setups: Record<string, Setup>) => {
      const game = await fight('Ab....\n......\n......', setups);
      const { state } = await play(game, (ctx) =>
        game.space.put(ctx, 'A', at(1, 0)),
      );
      return hasCondition(state.combatants['A'], 'prone');
    };
    expect(await end({ A: {}, b: {} })).toBe(true);
    expect(await end({ A: { size: 'tiny' }, b: {} })).toBe(false);
    expect(await end({ A: {}, b: { size: 'tiny' } })).toBe(false);
    expect(await end({ A: {}, b: { size: 'huge' } })).toBe(true);
  });
});

describe('a grapple on the map', () => {
  const grappled = (game: Awaited<ReturnType<typeof fight>>, data = {}) => ({
    ...game,
    state: {
      ...game.state,
      combatants: {
        ...game.state.combatants,
        b: addCondition(game.state.combatants['b'], {
          condition: 'grappled',
          source: 'A',
          data,
        }),
      },
    },
  });

  it('drags the creature along', async () => {
    const game = grappled(await fight('bA...'));
    const { state, value } = await play(game, (ctx) =>
      game.space.move(ctx, 'A', [at(2, 0), at(3, 0)], { dragging: 'b' }),
    );
    expect(value.refusal).toBeNull();
    expect(spot(state, 'b')).toEqual(at(2, 0));
    expect(hasCondition(state.combatants['b'], 'grappled')).toBe(true);
    expect(state.combatants['A'].budget.moved).toBe(20);
  });

  it('lets go when they are too far apart', async () => {
    const leave = async (data?: Record<string, number>) => {
      const game = grappled(await fight('bA...'), data);
      const { state } = await play(game, (ctx) =>
        game.space.move(ctx, 'A', [at(2, 0)]),
      );
      return hasCondition(state.combatants['b'], 'grappled');
    };
    expect(await leave()).toBe(false);
    expect(await leave({ reach: 10 })).toBe(true);
  });

  it('starts within 5 feet', async () => {
    const game = await fight('Ab.c', { A: { wielded: [] } }, { dice: [2] });
    const { value } = await play(game, async (ctx) => [
      await game.space.grapple(ctx, { attacker: 'A', target: 'c' }),
      await game.space.grapple(ctx, { attacker: 'A', target: 'b' }),
    ]);
    expect(value.map(refusalOf)).toEqual(['combat.out-of-range', undefined]);
  });
});

describe('pushed and pulled', () => {
  const pushed = async (
    drawing: string,
    by: string | Point,
    feet: number,
    options?: { pull?: boolean },
  ) => {
    const game = await fight(drawing);
    const { state } = await play(game, (ctx) =>
      game.combat.push(ctx, 'b', by, feet, options),
    );
    return names([spot(state, 'b')])[0];
  };

  it('goes straight away, up to an obstacle', async () => {
    expect(await pushed('Ab....', 'A', 10)).toBe('3,0');
    expect(await pushed('Ab.#..', 'A', 15)).toBe('2,0');
    expect(await pushed('Ab.c..', 'A', 15)).toBe('2,0');
    expect(await pushed('A...\n.b..\n....\n....', 'A', 10)).toBe('3,3');
    expect(await pushed('Ab....\n......', { x: 0.5, y: 1.5 }, 0)).toBe('1,0');
    expect(await pushed('.....\n.....\nA.b..', { x: 1.5, y: 4.5 }, 10)).toBe(
      '3,0',
    );
  });

  it('comes closer, not beyond', async () => {
    const pull = { pull: true };
    expect(await pushed('A...b', 'A', 10, pull)).toBe('2,0');
    expect(await pushed('A...b', 'A', 30, pull)).toBe('1,0');
    expect(await pushed('A...b', { x: 2.5, y: 0.5 }, 30, pull)).toBe('2,0');
    expect(await pushed('A...b', { x: 4.5, y: 0.5 }, 30, pull)).toBe('4,0');
  });

  it('is moved by a shove, without provoking', async () => {
    const game = await fight('Ab..', {}, { dice: [2], decide: yes });
    const { state } = await play(game, (ctx) =>
      game.space.shove(ctx, { attacker: 'A', target: 'b', effect: 'push' }),
    );
    expect(spot(state, 'b')).toEqual(at(2, 0));
  });
});

/** What a feature changes on who has it. */
const having = (modifiers: Modifiers) => ({
  effects: [createEffect({ id: 'trait', modifiers })],
});

describe('what the features of a creature change on the map', () => {
  it('goes through a creature one size larger, but does not stay there', async () => {
    const { state, space } = await fight('Ab.', {
      A: { size: 'small', ...having({ nimble: true }) },
      b: {},
    });
    expect(canPass(state, 'A', 'b')).toBe(true);
    expect(canPass(state, 'b', 'A')).toBe(false);
    expect(findRoute(state, 'A', at(2, 0))?.feet).toBe(15);
    expect(findRoute(state, 'A', at(1, 0))).toBeNull();
    expect(space).toBeInstanceOf(Space);
    const plain = await fight('Ab.', { A: { size: 'small' } });
    expect(canPass(plain.state, 'A', 'b')).toBe(false);
  });

  it('hides behind a larger creature', async () => {
    const small = { size: 'small', ...having({ hidesBehind: true }) } as const;
    const drawing = '.....\nA.C.b\n.....';
    const hidden = await fight(drawing, { A: small }, { dice: [18] });
    expect(watchersOf(hidden.state, 'A')).toEqual([]);
    const { value } = await play(hidden, (ctx) => hidden.space.hide(ctx, 'A'));
    expect(value.status).toBe('success');
    // Not one of its size, nor beside the way, nor without knowing how.
    const same = await fight(drawing, { A: small, C: { size: 'small' } });
    expect(watchersOf(same.state, 'A')).toEqual(['b']);
    const beside = await fight('..C..\n.....\nA...b', { A: small });
    expect(watchersOf(beside.state, 'A')).toEqual(['b']);
    const plain = await fight(drawing, { A: { size: 'small' } });
    expect(watchersOf(plain.state, 'A')).toEqual(['b']);
  });

  it('feels and sees with the senses it gains', async () => {
    const senses = { tremorsense: 60, darkvision: 60 };
    const { state } = await fight(
      'A..b',
      { A: having({ senses }) },
      {
        ambient: 'dark',
      },
    );
    expect(viewOf(state, 'A', 'b')).toBe('dim');
    expect(perceives(state, 'A', 'b')).toBe(true);
    expect(viewOf(state, 'b', 'A')).toBeNull();
  });

  it('grows where there is room, over where it stands', async () => {
    const grow = async (drawing: string) => {
      const game = await fight(drawing);
      const { state, value } = await play(game, (ctx) =>
        game.combat.resize(ctx, 'A', {
          id: 'form',
          modifiers: { size: 'large' },
        }),
      );
      return refusalOf(value) ?? [spot(state, 'A'), areaOf(state, 'A').size];
    };
    expect(await grow('A..\n...')).toEqual([at(0, 0), 2]);
    // The wall is on its right, and an enemy below.
    expect(await grow('...\n.A#\n.b.')).toEqual([at(0, 0), 2]);
    expect(await grow('#.#\n.A.\n#.#')).toBe('combat.no-room');
    expect(await grow('.b.\nbAb\n.b.'.replaceAll('b', '#'))).toBe(
      'combat.no-room',
    );
  });

  it('grows on its mount, if it is large enough', async () => {
    const game = await fight('m...\n....\n....', {
      R: { riding: { mount: 'm', controlled: false } },
      m: { size: 'huge', side: 'heroes' },
    });
    const { state } = await play(game, (ctx) =>
      game.combat.resize(ctx, 'R', {
        id: 'form',
        modifiers: { size: 'large' },
      }),
    );
    expect(state.combatants['R'].riding).not.toBeNull();
    expect(spot(state, 'R')).toEqual(at(0, 0));
  });

  it('is in the shadows when all of its space is', async () => {
    const lights = { torch: { at: at(0, 0), bright: 5, dim: 5 } };
    const { state, combat } = await fight(
      '.A.b\n..C.\n....',
      { C: { size: 'large' } },
      { ambient: 'dark', lights },
    );
    expect(['A', 'b', 'C'].map((id) => isShaded(state, id))).toEqual([
      false,
      true,
      true,
    ]);
    expect(combat.isShaded(state, 'b')).toBe(true);
    expect(combat.distance(state, 'A', 'b')).toBe(10);
  });
});

describe('teleported, falling, jumping', () => {
  it('goes only so far, and only where it sees', async () => {
    const game = await fight('A...#.b');
    const { value, state } = await play(game, async (ctx) => {
      const go = (x: number, elevation = 0) =>
        game.space.teleport(ctx, 'A', at(x, 0, elevation), {
          within: 15,
          sight: true,
        });
      return [
        refusalOf(await go(4)),
        refusalOf(await go(0, 20)),
        refusalOf(await go(3)),
        refusalOf(await go(5)),
      ];
    });
    expect(value).toEqual([
      'combat.too-far',
      'combat.too-far',
      undefined,
      'combat.blocked',
    ]);
    expect(spot(state, 'A')).toEqual(at(3, 0));
  });

  it('appears in the closest free place', async () => {
    const game = await fight('Ab.#');
    const { value } = await play(game, async (ctx) => [
      await game.space.teleport(ctx, 'A', at(1, 0)),
      await game.space.teleport(ctx, 'A', { x: 3, y: 0 }),
    ]);
    expect(value.map((run) => run.status === 'success' && run.value)).toEqual([
      at(0, 0),
      at(2, 0),
    ]);
    const full = await fight('Ab', {}, {});
    const { value: refused } = await play(full, (ctx) => {
      full.space.put(ctx, 'A', at(1, 0, 5));
      full.space.put(ctx, 'b', at(0, 0));
      return full.space.teleport(ctx, 'A', at(9, 9));
    });
    expect(refused.status).toBe('success');
    const huge = await fight('A..b\n....\n....', { A: { size: 'huge' } });
    const { value: none } = await play(huge, (ctx) => {
      huge.space.put(ctx, 'b', at(1, 1));
      return huge.space.teleport(ctx, 'A', at(0, 0));
    });
    expect(refusalOf(none)).toBe('combat.blocked');
  });

  it('leaves its mount', async () => {
    const game = await fight('m...', {
      R: { riding: { mount: 'm', controlled: false } },
      m: { size: 'medium', side: 'heroes' },
    });
    const { state } = await play(game, (ctx) =>
      game.space.teleport(ctx, 'R', at(0, 0)),
    );
    expect(state.combatants['R'].riding).toBeNull();
    expect(spot(state, 'R')).toEqual(at(1, 0));
  });

  it('falls from its elevation, with its rider', async () => {
    const game = await fight(
      'm...\n....',
      {
        m: { size: 'large', elevation: 20, side: 'heroes' },
        R: { elevation: 20, riding: { mount: 'm', controlled: false } },
      },
      { dice: [3, 3, 20, 2, 2, 20] },
    );
    const { state, value } = await play(game, async (ctx) => [
      await game.space.fall(ctx, 'm', { to: 20 }),
      await game.space.fall(ctx, 'm'),
    ]);
    expect(value[0].status === 'success' && value[0].value).toBeNull();
    expect(spot(state, 'm')).toEqual(at(0, 0));
    expect(state.combatants['m'].hitPoints.current).toBe(34);
    expect(state.combatants['R'].hitPoints.current).toBe(36);
  });

  it('jumps over a pit, and is struck when it leaves', async () => {
    const game = await fight('bA~~..', {}, { dice: [2, 2], decide: yes });
    const { state, value } = await play(game, (ctx) =>
      game.space.jump(ctx, 'A', { x: 2, y: 0 }),
    );
    expect(value.attacks).toHaveLength(1);
    expect(value.landing?.result?.success).toBe(false);
    expect(spot(state, 'A')).toEqual(at(2, 0));
    expect(hasCondition(state.combatants['A'], 'prone')).toBe(true);
  });

  it('refuses a jump too long, blocked, or stopped', async () => {
    const jump = async (
      drawing: string,
      x: number,
      setup: Setup = {},
      dice: number[] = [],
    ) => {
      const game = await fight(
        drawing,
        { A: {}, b: setup },
        { dice, decide: yes },
      );
      const { state, value } = await play(game, (ctx) =>
        game.space.jump(ctx, 'A', { x, y: 0 }),
      );
      return [value.refusal?.code, value.attacks.length, spot(state, 'A').x];
    };
    expect(await jump('bA....', 5)).toEqual(['combat.too-far', 0, 1]);
    expect(await jump('bA#...', 2)).toEqual(['combat.blocked', 0, 1]);
    const hammer = { wielded: ['hammer'] };
    expect(await jump('bA....', 2, hammer, [15, 5])).toEqual([
      'combat.prevented',
      1,
      3,
    ]);
    const strong = { wielded: ['sword'] };
    const game = await fight(
      'bA....',
      { A: { hitPoints: 5 }, b: strong },
      { dice: [15, 5], decide: yes },
    );
    const { value } = await play(game, (ctx) =>
      game.space.jump(ctx, 'A', { x: 2, y: 0 }),
    );
    expect(value.refusal?.code).toBe('combat.dead');
  });
});

describe('a mount on the map', () => {
  const horse = { size: 'large', side: 'heroes' } as const;

  it('is mounted from 5 feet, then carries its rider', async () => {
    const game = await fight('A.h...\n......', { A: {}, h: horse });
    const { state, value } = await play(game, async (ctx) => {
      const far = await game.space.mount(ctx, 'A', 'h');
      await game.space.move(ctx, 'A', [at(1, 0)]);
      const near = await game.space.mount(ctx, 'A', 'h');
      const moved = await game.space.move(ctx, 'h', [at(3, 0), at(4, 0)]);
      return [refusalOf(far), refusalOf(near), moved.refusal];
    });
    expect(value).toEqual(['combat.out-of-range', undefined, null]);
    expect(spot(state, 'A')).toEqual(at(4, 0));
    expect(areaOf(state, 'A')).toEqual({ x: 4, y: 0, size: 2 });
  });

  const riding = { mount: 'h', controlled: true };

  it('is left for a free square beside it', async () => {
    const dismount = async (to?: Cell) => {
      const game = await fight('.h..\n....', { A: { riding }, h: horse });
      // The mount plays first: only its rider acts, the turn after.
      const { state } = await play(game, () => null);
      const next = { ...game, state };
      const done = await play(next, (ctx) => game.space.dismount(ctx, 'A', to));
      return refusalOf(done.value) ?? names([spot(done.state, 'A')])[0];
    };
    expect(await dismount()).toBe('0,0');
    expect(await dismount({ x: 3, y: 1 })).toBe('3,1');
    expect(await dismount({ x: 2, y: 1 })).toBe('combat.blocked');
  });

  it('keeps its rider in its space when there is no room beside', async () => {
    const game = await fight('m', {
      R: { riding: { mount: 'm', controlled: false }, size: 'small' },
      m: { side: 'heroes' },
    });
    const { state, value } = await play(game, async (ctx) => {
      const refused = await game.space.dismount(ctx, 'R');
      await game.combat.push(ctx, 'R', { x: 0, y: 0 }, 5);
      return refusalOf(refused);
    });
    expect(value).toBe('combat.blocked');
    expect(state.combatants['R'].riding).toBeNull();
    expect(spot(state, 'R')).toEqual(at(0, 0));
    // It ends its turn in the space of another one.
    expect(hasCondition(state.combatants['R'], 'prone')).toBe(true);
  });

  it('falls where it is when there is no other room', async () => {
    const game = await fight('b', {}, { dice: [1, 1] });
    const crowded = {
      ...game,
      state: {
        ...game.state,
        combatants: { ...game.state.combatants, c: combatantOf('c') },
        space: {
          ...game.state.space,
          tokens: {
            b: { ...at(0, 0, 20), side: null } as never,
            c: { ...at(0, 0), side: null } as never,
          },
        },
      },
    };
    const { state } = await play(crowded, (ctx) => game.space.fall(ctx, 'b'));
    expect(spot(state, 'b')).toEqual(at(0, 0));
  });

  it('is left at once when it dies, or when the rider is pushed', async () => {
    const game = await fight('.h...b\n......', {
      A: { riding },
      h: horse,
      b: {},
    });
    const { state } = await play(game, async (ctx) => {
      await game.combat.push(ctx, 'A', 'b', 5);
    });
    expect(spot(state, 'A')).toEqual(at(0, 0));
    const dead = await play(game, (ctx) =>
      game.combat.change(ctx, 'h', (value) => takeDamage(value, 200)),
    );
    expect(spot(dead.state, 'A')).toEqual(at(1, 0));
    expect(dead.state.combatants['A'].riding).toBeNull();
  });
});

describe('cover', () => {
  const cover = async (drawing: string, setups: Record<string, Setup> = {}) => {
    const { state } = await fight(drawing, setups);
    return coverFrom(state, 'A', 'b');
  };

  it('comes from the walls', async () => {
    expect(await cover('A..b')).toBeNull();
    expect(await cover('A.#b\n....')).toBe('half');
    expect(await cover('.#.\nA#b\n.#.')).toBe('total');
    // Past the end of a long wall.
    const { state } = await fight('A.#b\n..#.\n....\n....');
    expect(coverFrom(state, { x: 2, y: 3 }, 'b')).toBe('three-quarters');
  });

  it('comes from creatures and low obstacles', async () => {
    expect(await cover('A.c.b')).toBe('half');
    expect(await cover('A.C.b')).toBe('half');
    expect(await cover('A._b')).toBe('half');
    expect(await cover('A.=b')).toBe('three-quarters');
    expect(await cover('A.c.b', { c: { elevation: 10 } })).toBeNull();
    expect(await cover('A._b', { b: { elevation: 10 } })).toBeNull();
    // Not from its own mount.
    expect(
      await cover('A..h..\n......', {
        b: { riding: { mount: 'h', controlled: false } },
        h: { size: 'large' },
      }),
    ).toBeNull();
  });

  it('comes from the most exposed square of a large creature', async () => {
    expect(await cover('A.#b.\n.....', { b: { size: 'large' } })).toBeNull();
    // A square taken by a wall is not one.
    expect(await cover('A...b.\n....##', { b: { size: 'large' } })).toBeNull();
  });

  it('counts in an attack, and refuses it when total', async () => {
    const game = await fight(
      'A._b\n....\n##..\ncA..',
      { A: { wielded: ['bow'], ammunition: { bow: 9 } } },
      { dice: [10, 1] },
    );
    const { value } = await play(game, (ctx) =>
      game.space.attack(ctx, { attacker: 'A', target: 'b', weapon: 'bow' }),
    );
    expect(value.status === 'success' && value.value.test?.difficulty).toBe(12);
    const wall = await fight('.#.\nA#b\n.#.', { A: { wielded: ['bow'] } });
    const { value: refused } = await play(wall, (ctx) =>
      wall.space.attack(ctx, { attacker: 'A', target: 'b', weapon: 'bow' }),
    );
    expect(refusalOf(refused)).toBe('combat.covered');
  });
});

describe('light and sight', () => {
  it('fades with the distance, and stops at a wall', async () => {
    const { state } = await fight(
      '.A.....#.',
      {},
      { ambient: 'dark', lights: { torch: { at: 'A', bright: 10, dim: 10 } } },
    );
    const lights = [1, 3, 4, 5, 6, 8].map((x) => lightAt(state, { x, y: 0 }));
    expect(lights).toEqual(['bright', 'bright', 'dim', 'dim', 'dark', 'dark']);
    const lamp = { at: at(5, 0, 20), bright: 5, dim: 15 };
    const hung = { ...state, space: { ...state.space, lights: { lamp } } };
    expect(lightAt(hung, { x: 5, y: 0 })).toBe('dim');
    expect(lightAt(hung, { x: 6, y: 0 })).toBe('dark');
    const floor = { at: { x: 5, y: 0 }, bright: 5, dim: 0 };
    const low = { ...state, space: { ...state.space, lights: { floor } } };
    expect(lightAt(low, { x: 5, y: 0 })).toBe('bright');
  });

  it('goes one way from a bullseye lantern', async () => {
    const lantern = (direction: { x: number; y: number }) => ({
      ambient: 'dark' as const,
      lights: { lantern: { at: 'A', bright: 10, dim: 10, direction } },
    });
    const { state } = await fight(
      '......\n......\n.A....\n......',
      {},
      lantern({ x: 2, y: 0 }),
    );
    const row = (y: number) =>
      [0, 1, 2, 3, 4, 5].map((x) => lightAt(state, { x, y }));
    expect(row(2)).toEqual([
      'dark',
      'bright',
      'bright',
      'bright',
      'dim',
      'dim',
    ]);
    expect(row(1)).toEqual(['dark', 'dark', 'dark', 'bright', 'dim', 'dim']);
    expect(row(0)).toEqual(['dark', 'dark', 'dark', 'dark', 'dark', 'dim']);
    const nowhere = await fight('A.', {}, lantern({ x: 0, y: 0 }));
    expect(() => lightAt(nowhere.state, { x: 1, y: 0 })).toThrow('direction');
  });

  it('is seen according to the light and the senses', async () => {
    const view = async (
      drawing: string,
      senses: Creature['senses'],
      ambient: 'dark' | 'dim' | 'bright' = 'bright',
    ) => {
      const { state } = await fight(drawing, { A: { senses } }, { ambient });
      return viewOf(state, 'A', 'b');
    };
    expect(await view('A.b', {})).toBe('clear');
    expect(await view('A.b', {}, 'dim')).toBe('dim');
    expect(await view('A.b', {}, 'dark')).toBeNull();
    expect(await view('A.b', { darkvision: 60 }, 'dark')).toBe('dim');
    expect(await view('A.b', { darkvision: 60 }, 'dim')).toBe('clear');
    expect(await view('A.b', { darkvision: 5 }, 'dark')).toBeNull();
    expect(await view('A.b', { truesight: 10 }, 'dark')).toBe('clear');
    expect(await view('A.b', { blindsight: 10 }, 'dark')).toBe('clear');
    expect(await view('A%b\n...', {})).toBe('clear');
    expect(await view('.%.\nA%b\n.%.', {})).toBeNull();
    expect(await view('.|.\nA|b\n.|.', { truesight: 60 })).toBeNull();
    expect(await view('.|.\nA|b\n.|.', { blindsight: 60 })).toBe('clear');
    expect(await view('.#.\nA#b\n.#.', { blindsight: 60 })).toBeNull();
  });

  it('is lightly obscured by the foliage', async () => {
    const game = await fight('A...');
    const { grid } = parseGrid('..::', LEGEND);
    const state = {
      ...game.state,
      combatants: { ...game.state.combatants, b: combatantOf('b') },
      space: {
        ...game.state.space,
        grid,
        tokens: {
          ...game.state.space.tokens,
          b: { ...at(2, 0), side: 'foes' } as never,
        },
      },
    };
    expect(viewOf(state, 'A', 'b')).toBe('dim');
    expect(sightSituation(state, 'A', 'b')).toEqual({
      disadvantage: ['lightly obscured'],
    });
    expect(sightSituation(state, 'b', 'A')).toEqual({});
  });

  it('is felt through the ground, not in the air', async () => {
    const { state } = await fight(
      'A#b.c',
      { A: { senses: { tremorsense: 60 } }, c: { elevation: 10 } },
      { ambient: 'dark' },
    );
    expect(sees(state, 'A', 'b')).toBe(false);
    expect(perceives(state, 'A', 'b')).toBe(true);
    expect(perceives(state, 'A', 'c')).toBe(false);
    expect(perceives(state, 'b', 'A')).toBe(false);
  });

  it('gives advantage to who strikes from the dark', async () => {
    const strike = async (attacker: Setup, target: Setup) => {
      const game = await fight(
        'Ab',
        { A: attacker, b: target },
        { ambient: 'dark', dice: [10, 10, 1] },
      );
      const { value } = await play(game, (ctx) =>
        game.space.attack(ctx, { attacker: 'A', target: 'b', weapon: 'sword' }),
      );
      if (value.status === 'failure') throw new Error(value.reason.code);
      const { advantage, disadvantage } = value.value.test ?? {};
      return { advantage, disadvantage };
    };
    const sighted = { senses: { darkvision: 60 } };
    expect(await strike(sighted, {})).toEqual({
      advantage: ['unseen'],
      disadvantage: [],
    });
    expect(await strike({}, sighted)).toEqual({
      advantage: [],
      disadvantage: ['target unseen'],
    });
  });

  it('provokes nobody that does not see', async () => {
    const game = await fight('bA..', {}, { ambient: 'dark', decide: yes });
    const { value } = await play(game, (ctx) =>
      game.space.move(ctx, 'A', [at(2, 0)]),
    );
    expect(value.attacks).toEqual([]);
  });
});

describe('the actions on the map', () => {
  it('hides only out of sight', async () => {
    const hide = async (drawing: string) => {
      const game = await fight(drawing, { A: {}, b: {} }, { dice: [20] });
      const { state, value } = await play(game, (ctx) =>
        game.space.hide(ctx, 'A'),
      );
      return (
        refusalOf(value) ?? hasCondition(state.combatants['A'], 'invisible')
      );
    };
    expect(await hide('A.b')).toBe('combat.in-sight');
    expect(await hide('.#.\nA#b\n.#.')).toBe(true);
    const { state } = await fight('AB\nh.\n..', {
      A: {},
      h: { side: 'heroes' },
    });
    expect(watchersOf(state, 'A')).toEqual([]);
  });

  it('searches with what the light allows', async () => {
    const search = async (
      ambient: 'dark' | 'dim' | 'bright',
      more: { sight?: boolean } = {},
      skill: 'perception' | 'insight' = 'perception',
    ) => {
      const game = await fight('A.b', {}, { ambient, dice: [10, 10] });
      const { value } = await play(game, (ctx) =>
        game.space.search(ctx, 'A', { skill, target: 'b', ...more }),
      );
      if (value.status === 'failure') throw new Error(value.reason.code);
      const { disadvantage, automatic } = value.value;
      return [disadvantage, automatic ?? null];
    };
    expect(await search('bright')).toEqual([[], null]);
    expect(await search('dim')).toEqual([['lightly obscured'], null]);
    expect(await search('dark')).toEqual([[], 'failure']);
    expect(await search('dark', { sight: false })).toEqual([[], null]);
    expect(await search('dark', {}, 'insight')).toEqual([[], null]);
  });

  it('helps and heals within 5 feet', async () => {
    const game = await fight('Ab.c', {}, { dice: [15] });
    const { value } = await play(game, async (ctx) => {
      const help = (target: string) =>
        game.space.help(ctx, 'A', { target, allies: [] });
      const tell = { ally: 'c', skill: 'arcana' } as const;
      return [
        await game.space.firstAid(ctx, 'A', 'c'),
        await help('c'),
        await game.space.help(ctx, 'A', tell),
        await help('b'),
        await game.space.firstAid(ctx, 'A', 'b'),
      ].map(refusalOf);
    });
    expect(value).toEqual([
      'combat.out-of-range',
      'combat.out-of-range',
      'combat.untrained',
      undefined,
      'combat.spent',
    ]);
  });

  it('is hindered by any enemy next to a shooter', async () => {
    const shoot = async (drawing: string, dice: number[]) => {
      const game = await fight(drawing, { A: { wielded: ['bow'] } }, { dice });
      const { value } = await play(game, (ctx) =>
        game.space.attack(ctx, { attacker: 'A', target: 'b', weapon: 'bow' }),
      );
      if (value.status === 'failure') throw new Error(value.reason.code);
      return value.value.test?.disadvantage;
    };
    expect(await shoot('cA..b', [10, 10, 1])).toEqual(['enemy too close']);
    expect(await shoot('CA..b', [10, 1])).toEqual([]);
    expect(await shoot('.Ab..', [10, 10, 1])).toEqual(['enemy too close']);
  });

  it('cleaves next to the first target only', async () => {
    const game = await fight(
      '.b.\nA..\n.cd',
      { A: { wielded: ['axe'] } },
      { dice: [15, 1, 15, 1] },
    );
    const { value } = await play(game, async (ctx) => {
      const strike = (target: string, extra?: 'cleave') =>
        game.space.attack(ctx, { attacker: 'A', target, weapon: 'axe', extra });
      return [await strike('b'), await strike('c', 'cleave')].map(refusalOf);
    });
    expect(value).toEqual([undefined, 'combat.out-of-range']);
  });
});

describe('an area of effect', () => {
  const drawn = (state: SpaceState, zone: Zone) => {
    const { width, height } = state.space.grid;
    const found = new Set(names(squaresIn(state, zone)));
    return Array.from({ length: height }, (_, y) =>
      Array.from({ length: width }, (_, x) =>
        found.has(`${x},${y}`) ? 'x' : '.',
      ).join(''),
    );
  };
  const field = (rows: number, columns: number) =>
    Array(rows).fill('.'.repeat(columns)).join('\n');

  it('has the shape of a sphere or a cylinder', async () => {
    const { state } = await fight(field(6, 6));
    const origin = { x: 3, y: 3 };
    const disc = ['......', '..xx..', '.xxxx.', '.xxxx.', '..xx..', '......'];
    expect(drawn(state, { shape: 'sphere', origin, radius: 10 })).toEqual(disc);
    expect(
      drawn(state, { shape: 'cylinder', origin, radius: 10, height: 20 }),
    ).toEqual(disc);
  });

  it('starts from the edge of a creature', async () => {
    const { state } = await fight(`.....\n.....\nA...b\n.....\n.....`);
    const from = aim(state, 'A', 'b');
    expect(from).toEqual({
      origin: { x: 1, y: 2.5 },
      direction: { x: 4, y: 0 },
      elevation: 0,
    });
    expect(drawn(state, { shape: 'cone', length: 15, ...from })).toEqual([
      '.....',
      '...x.',
      '.xxx.',
      '...x.',
      '.....',
    ]);
    expect(
      drawn(state, { shape: 'line', length: 15, width: 5, ...from })[2],
    ).toBe('.xxx.');
    expect(drawn(state, { shape: 'cube', size: 15, ...from })).toEqual([
      '.....',
      '.xxx.',
      '.xxx.',
      '.xxx.',
      '.....',
    ]);
    // Two squares wide, not three.
    expect(drawn(state, { shape: 'cube', size: 10, ...from })).toEqual([
      '.....',
      '.xx..',
      '.xx..',
      '.....',
      '.....',
    ]);
    const diagonal = aim(state, 'A', { x: 4.5, y: 0 - 1.5 });
    expect(
      squaresIn(state, { shape: 'line', length: 15, width: 5, ...diagonal }),
    ).toEqual([
      { x: 2, y: 0 },
      { x: 1, y: 1 },
    ]);
    expect(() => aim(state, 'A', 'A')).toThrow('"A" aims at itself');
    expect(() =>
      squaresIn(state, {
        shape: 'cone',
        length: 15,
        origin: { x: 0, y: 0 },
        direction: { x: 0, y: 0 },
      }),
    ).toThrow('A cone needs a direction');
  });

  it('surrounds a creature, itself excepted', async () => {
    const { state } = await fight('.....\n.A.b.\n.....\n..c..');
    const zone: Zone = { shape: 'emanation', from: 'A', distance: 5 };
    expect(drawn(state, zone)).toEqual(['xxx..', 'xxx..', 'xxx..', '.....']);
    expect(creaturesIn(state, zone)).toEqual([]);
    expect(
      creaturesIn(state, { ...zone, distance: 10 }).map(({ id }) => id),
    ).toEqual(['b', 'c']);
  });

  it('stops at a wall, and gives the cover of the rest', async () => {
    const { state } = await fight(
      `
        ...#...
        ...#.c.
        ...#...
        .._....
        A......
        .b.....
      `,
      { A: {}, b: {}, c: {} },
    );
    const zone: Zone = {
      shape: 'sphere',
      origin: { x: 1.5, y: 1.5 },
      radius: 25,
    };
    const hit = creaturesIn(state, zone);
    expect(hit.map(({ id }) => id)).toEqual(['A', 'b']);
    expect(coverSituation(null)).toEqual({});
    expect(coverSituation('half')).toEqual({
      bonuses: [{ label: 'half cover', value: 2 }],
    });
    // Only seen by its middle, it still has a chance.
    const slit = await fight('.#.\n.=b\n.#.');
    expect(
      creaturesIn(slit.state, {
        shape: 'sphere',
        origin: { x: 0.5, y: 1.5 },
        radius: 20,
      }),
    ).toEqual([{ id: 'b', cover: 'three-quarters' }]);
  });

  it('has a height', async () => {
    const { state } = await fight('A.b..', { b: { elevation: 20 } });
    const origin = { x: 2.5, y: 0.5 };
    const from = aim(state, 'A', origin);
    const touches = (zone: Zone) =>
      creaturesIn(state, zone).some(({ id }) => id === 'b');
    expect(touches({ shape: 'sphere', origin, radius: 20 })).toBe(true);
    expect(touches({ shape: 'sphere', origin, radius: 15 })).toBe(false);
    const cylinder = { shape: 'cylinder', origin, radius: 5 } as const;
    expect(touches({ ...cylinder, height: 40 })).toBe(true);
    expect(touches({ ...cylinder, height: 20 })).toBe(false);
    expect(touches({ ...cylinder, elevation: 30, height: 20 })).toBe(false);
    expect(touches({ shape: 'cube', size: 15, ...from })).toBe(false);
    expect(touches({ shape: 'cone', length: 30, ...from })).toBe(false);
    expect(touches({ shape: 'line', length: 30, width: 5, ...from })).toBe(
      false,
    );
    const around = { shape: 'emanation', from: 'A' } as const;
    expect(touches({ ...around, distance: 15 })).toBe(false);
    expect(touches({ ...around, distance: 20 })).toBe(true);
  });
});

describe('the dead', () => {
  it('leave their space, and are pushed out of a full one', async () => {
    const game = await fight('Ab..');
    const { state } = await play(game, (ctx) => {
      game.combat.change(ctx, 'b', (value) => takeDamage(value, 200));
      return game.space.move(ctx, 'A', [at(1, 0)]);
    });
    expect(spot(state, 'A')).toEqual(at(1, 0));
    const back = await play({ ...game, state }, (ctx) =>
      game.combat.change(ctx, 'b', (value) => revive(value)),
    );
    expect(closestPlace(back.state, 'b', tokenOf(back.state, 'b'))).toEqual(
      at(0, 0),
    );
  });
});
