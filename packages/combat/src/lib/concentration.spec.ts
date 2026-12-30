import type { Creature } from '@fdw-dnd5/character';
import { Pipeline, defineOrders, replay } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';
import {
  Combat,
  concentrate,
  concentrationOf,
  createCombatant,
  endConcentration,
  holdsNothing,
  type CombatRefusal,
  type CombatState,
  type Context,
} from '../index.js';

/** The concentration, and what the spells need of a fight. */

const creature = (id: string): Creature => ({
  id,
  abilities: {
    strength: 10,
    dexterity: 10,
    constitution: 14,
    intelligence: 10,
    wisdom: 10,
    charisma: 10,
  },
  proficiencyBonus: 2,
  saves: [],
  skills: {},
});
const begin = async () => {
  const fighters = ['ana', 'bo', 'cy'].map((id) =>
    createCombatant({ creature: creature(id), hitPoints: 40 }),
  );
  return (await new Combat(() => 10).begin(fighters)).state;
};

const { step } = defineOrders(['step']);

async function play(
  state: CombatState,
  fn: (ctx: Context<CombatState>) => Promise<void>,
) {
  const pipeline = new Pipeline<CombatState, CombatRefusal>();
  pipeline.use({ source: 'test', order: step, middleware: fn });
  const run = await pipeline.run(state);
  if (run.status === 'failure') throw new Error(run.reason.code);
  expect(replay(state, run.journal)).toEqual(run.value);
  return run.value;
}

const names = (state: CombatState) =>
  Object.values(state.combatants).map(({ effects }) =>
    effects.map(({ id }) => id),
  );
const aura = { id: 'aura', source: 'ana', heldBy: 'ana' };

/** Ana holds an aura on the others. */
const held = async (combat: Combat, onCreatures: boolean) =>
  play(await begin(), async (ctx) => {
    concentrate(combat, ctx, 'ana', { on: 'aura', onCreatures });
    combat.apply(ctx, 'bo', aura);
    combat.apply(ctx, 'cy', aura);
  });

describe('the concentration', () => {
  it('ends the effects it holds, wherever they are', async () => {
    const combat = new Combat(loadedRoller([]));
    const state = await held(combat, true);
    expect(concentrationOf(state.combatants['ana'])?.data).toEqual({
      on: 'aura',
      onCreatures: true,
    });
    const after = await play(state, async (ctx) => {
      combat.apply(ctx, 'bo', { id: 'aura', source: 'x', heldBy: 'x' });
      endConcentration(combat, ctx, 'ana');
    });
    expect(names(after)).toEqual([[], ['aura'], []]);
  });

  it('gives way to another one', async () => {
    const combat = new Combat(loadedRoller([]));
    const after = await play(await held(combat, true), async (ctx) =>
      concentrate(combat, ctx, 'ana', { on: 'fog' }),
    );
    expect(names(after)).toEqual([['concentration'], [], []]);
  });

  it('ends with the last effect, if it is on creatures', async () => {
    for (const onCreatures of [true, false]) {
      const combat = new Combat(loadedRoller([]));
      const after = await play(await held(combat, onCreatures), async (ctx) => {
        for (const id of ['bo', 'cy']) {
          expect(holdsNothing(ctx.value, 'ana')).toBe(false);
          combat.change(ctx, id, (value) => ({ ...value, effects: [] }));
        }
      });
      expect(names(after)[0]).toEqual(onCreatures ? [] : ['concentration']);
    }
    // Who holds it may not be there.
    expect(holdsNothing(await begin(), 'nobody')).toBe(false);
  });

  it('asks for a save after damage, not after none', async () => {
    const combat = new Combat(loadedRoller([8, 7]));
    const hit = (state: CombatState, dice: string) =>
      play(state, async (ctx) => {
        const parts = [{ dice, type: 'fire' as const }];
        await combat.damage(ctx, { target: 'ana', parts });
      });
    let state = await hit(await held(combat, true), '0');
    state = await hit(state, '20');
    expect(names(state)).toEqual([['concentration'], ['aura'], ['aura']]);
    expect(names(await hit(state, '1'))).toEqual([[], [], []]);
  });
});

describe('what a spell needs of a fight', () => {
  it('is the Magic action, that a feature may follow', async () => {
    const combat = new Combat(loadedRoller([]));
    const state = await play(await begin(), async (ctx) => {
      expect((await combat.magic(ctx, 'ana')).status).toBe('success');
      expect(await combat.magic(ctx, 'ana')).toMatchObject({
        reason: { code: 'combat.spent' },
      });
    });
    expect(state.combatants['ana'].budget).toMatchObject({
      action: false,
      followUp: 'magic',
    });
  });

  it('is to come out of hiding by speaking', async () => {
    const combat = new Combat(loadedRoller([15]));
    await play(await begin(), async (ctx) => {
      await combat.hide(ctx, 'ana');
      combat.endOn(ctx, 'ana', 'casts');
      expect(names(ctx.value)[0]).toEqual(['hidden']);
      combat.endOn(ctx, 'ana', 'speaks');
      expect(names(ctx.value)[0]).toEqual([]);
    });
  });

  it('is its mark on what it rolls', async () => {
    const combat = new Combat(loadedRoller([3, 5, 2]));
    const spell = { id: 'burst', level: 1 };
    await play(await begin(), async (ctx) => {
      const run = await combat.blast(ctx, {
        targets: [{ id: 'bo' }],
        save: { ability: 'dexterity', difficulty: 10, spell },
        parts: [{ dice: '1d6', type: 'fire' }],
      });
      expect(run).toMatchObject({
        value: [
          { save: { spell }, damage: { spell: { ...spell, hit: false } } },
        ],
      });
    });
  });
});
