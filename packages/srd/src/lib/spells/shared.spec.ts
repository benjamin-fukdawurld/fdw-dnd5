import {
  Combat,
  createCombatant,
  statusOf,
  type CombatRefusal,
  type CombatState,
  type CombatTest,
  type Context,
} from '@fdw-dnd5/combat';
import { createEffect, type EffectInput } from '@fdw-dnd5/effects';
import { Pipeline, defineOrders } from '@fdw-kit/pipeline';
import {
  isTooFar,
  resist,
  seesTarget,
  seesThrough,
  torment,
} from './shared.js';

/** What several spells share, in the cases that no spell of the SRD reaches. */

const { step } = defineOrders(['step']);
const person = (id: string, effects: EffectInput[] = [], senses = {}) =>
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
      senses,
    },
    hitPoints: 20,
    effects: effects.map(createEffect),
  });

/** Runs something in a fight between ana and bo. */
async function during(
  fn: (ctx: Context<CombatState>, combat: Combat) => Promise<void>,
  effects: EffectInput[] = [],
) {
  const combat = new Combat((faces) => Math.min(faces, 10));
  const { state } = await combat.begin([person('ana', effects), person('bo')]);
  const pipeline = new Pipeline<CombatState, CombatRefusal>();
  pipeline.use({
    source: 'test',
    order: step,
    middleware: (ctx) => fn(ctx, combat),
  });
  const run = await pipeline.run(state);
  if (run.status === 'failure') throw new Error(run.reason.code);
  return run.value;
}

const testBy = (effects: EffectInput[], senses = {}, target: object | null) =>
  ({ roller: statusOf(person('ana', effects, senses)), target }) as CombatTest;

it('who attacks sees its target, or does without its eyes', () => {
  const near = { distance: 10 };
  const blinded = { id: 'dust', conditions: ['blinded' as const] };
  expect(seesTarget(testBy([], {}, near))).toBe(true);
  expect(seesTarget(testBy([{ id: 'bless' }], {}, near))).toBe(true);
  expect(seesTarget(testBy([blinded], {}, near))).toBe(false);
  expect(seesTarget(testBy([], {}, { unseen: ['target'] }))).toBe(false);

  expect(seesThrough(testBy([], {}, near))).toBe(false);
  expect(seesThrough(testBy([], { blindsight: 10 }, near))).toBe(true);
  expect(seesThrough(testBy([], { truesight: 5 }, near))).toBe(false);
  // Without a target, there is nothing to see through.
  expect(seesThrough(testBy([], {}, null))).toBe(true);
});

it('a torment goes on without who began it', async () => {
  const { combatants, turn } = await during(async (ctx, combat) => {
    for (const source of [null, 'gone', 'bo']) {
      const effect = createEffect({ id: 'thorns', source });
      const dice = { count: 1, faces: 4 };
      await torment(ctx, effect, combat, dice, 'piercing');
    }
  });
  expect(combatants[turn.current as string].hitPoints.current).toBe(8);
});

it('nobody resists what is already over', async () => {
  const thorns = createEffect({ id: 'thorns', data: { difficulty: 30 } });
  await during(
    async (ctx, combat) => {
      expect(await resist(ctx, thorns, combat, 'bo', 'strength')).toBe(true);
      expect(await resist(ctx, thorns, combat, 'ana', 'strength')).toBe(false);
      combat.change(ctx, 'ana', (value) => ({ ...value, dead: true }));
      expect(await resist(ctx, thorns, combat, 'ana', 'strength')).toBe(true);
    },
    [thorns],
  );
});

it('a bond breaks when its maker is gone', async () => {
  await during(async (ctx, combat) => {
    expect(isTooFar(ctx, combat, 'ana', 'bo')).toBe(false);
    expect(isTooFar(ctx, combat, 'ana', 'gone')).toBe(true);
    combat.apply(ctx, 'bo', { id: 'mist', modifiers: { away: true } });
    expect(isTooFar(ctx, combat, 'ana', 'bo')).toBe(true);
  });
});
