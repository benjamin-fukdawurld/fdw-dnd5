import {
  Combat,
  createCombatant,
  currentSpeed,
  type CombatRefusal,
  type Context,
} from '@fdw-dnd5/combat';
import { hasCondition } from '@fdw-dnd5/effects';
import { Space, createBattlefield, type SpaceState } from '@fdw-dnd5/space';
import { defineOrders } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';
import { SPILLS, lightOil, spill, type SpillId } from './spills.js';

/** What is spread on the squares of a map. */

type Ctx = Context<SpaceState>;
const { act } = defineOrders(['act']);

async function scene(rolls: number[]) {
  const combat = new Combat<SpaceState>(loadedRoller([20, 10, ...rolls]));
  const space = new Space(combat);
  for (const one of SPILLS) space.areas.register(one);
  const fighters = ['ana', 'bo'].map((id) =>
    createCombatant({
      creature: {
        id,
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
      hitPoints: 30,
    }),
  );
  let { state } = await space.begin(
    fighters,
    createBattlefield({
      grid: { width: 8, height: 4, tiles: {} },
      tokens: { ana: { x: 0, y: 1 }, bo: { x: 6, y: 1 } },
    }),
  );
  return {
    space,
    state: () => state,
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
      state = run.value;
    },
  };
}

const at = (x: number, y = 1) => ({ x, y });
const codeOf = (run: { status: string; reason?: CombatRefusal }) =>
  run.reason?.code;

it('stops who steps on caltrops, close to who spread them', async () => {
  const { space, turn, state } = await scene([14]);
  const spread = (ctx: Ctx, what: SpillId, x: number, y: number) =>
    spill(space, ctx, 'ana', what, { x, y });
  await turn(async (ctx) => {
    expect(codeOf(await spread(ctx, 'caltrops', 2.5, 1.5))).toBe(
      'combat.out-of-range',
    );
    expect(await spread(ctx, 'caltrops', 1.5, 1.5)).toMatchObject({
      value: 'caltrops:ana',
    });
    expect(codeOf(await spread(ctx, 'oil', 1.5, 1.5))).toBe('combat.spent');
  });
  await turn(async (ctx) => {
    const path = [at(5), at(4), at(3), at(2), at(1)];
    await space.move(ctx, 'bo', path);
    const { bo } = ctx.value.combatants;
    expect(bo.hitPoints.current).toBe(29);
    expect(currentSpeed(bo)).toBe(0);
  });
  expect(state().space.areas['caltrops:ana'].squares).toEqual(['1,1']);
});

it('makes who crosses ball bearings fall', async () => {
  const { space, turn, state } = await scene([9]);
  await turn((ctx) =>
    spill(space, ctx, 'ana', 'ball-bearings', { x: 2, y: 2 }),
  );
  expect(state().space.areas['ball-bearings:ana'].squares).toEqual([
    '1,1',
    '2,1',
    '1,2',
    '2,2',
  ]);
  await turn(async (ctx) => {
    const path = [at(5), at(4), at(3), at(2), at(1)];
    const { refusal } = await space.move(ctx, 'bo', path);
    expect(refusal?.code).toBe('combat.prone');
  });
  expect(hasCondition(state().combatants['bo'], 'prone')).toBe(true);
});

it('burns two rounds once lit, once per turn', async () => {
  const { space, turn, state } = await scene([]);
  const left = (id: string) => state().combatants[id].hitPoints.current;
  await turn(async (ctx) => {
    await spill(space, ctx, 'ana', 'oil', { x: 1.5, y: 1.5 });
    await space.move(ctx, 'ana', [at(1)]);
  });
  // Nothing before it burns.
  expect(left('ana')).toBe(30);
  await turn((ctx) => {
    const key = lightOil(space, ctx, 'oil:ana');
    expect(key).toBe('burning-oil:ana');
    expect(() => lightOil(space, ctx, key)).toThrow('no oil');
  });
  await turn(async (ctx) => {
    await space.move(ctx, 'ana', [at(0), at(1)]);
  });
  expect(left('ana')).toBe(25);
  await turn();
  await turn();
  expect(left('ana')).toBe(20);
  expect(Object.keys(state().space.areas)).toEqual(['burning-oil:ana']);
  await turn();
  expect(state().space.areas).toEqual({});
});
