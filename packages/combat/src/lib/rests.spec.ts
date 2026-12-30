import type { Creature } from '@fdw-dnd5/character';
import {
  hasCondition,
  inspire,
  lasting,
  resourceLeft,
  scriptedDecisions,
  type EffectInput,
  type ScriptedAnswer,
} from '@fdw-dnd5/effects';
import { defineOrders, type IMiddlewareContext } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';
import {
  Combat,
  addCondition,
  applyEffect,
  createCombatant,
  fallAsleep,
  hitDice,
  hitDiceLeft,
  hitDiceOf,
  longRest,
  passTime,
  shortRest,
  stopSleeping,
  takeDamage,
  type CombatRefusal,
  type CombatState,
  type Combatant,
  type CombatantInput,
} from '../index.js';

/** The rests, the hit dice and the time they take. */

type Context = IMiddlewareContext<CombatState, CombatRefusal>;

const D8 = 'hit-dice:d8';
const D10 = 'hit-dice:d10';

const person = (
  input: Partial<CombatantInput> & { constitution?: number } = {},
  current = 5,
): Combatant => {
  const { constitution = 14, ...more } = input;
  const creature: Creature = {
    id: 'ana',
    abilities: {
      strength: 10,
      dexterity: 10,
      constitution,
      intelligence: 10,
      wisdom: 10,
      charisma: 10,
    },
    proficiencyBonus: 2,
    saves: [],
    skills: {},
  };
  const combatant = createCombatant({
    creature,
    hitPoints: 40,
    deathSaves: true,
    resources: hitDice({ 8: 1, 10: 2 }),
    ...more,
  });
  return { ...combatant, hitPoints: { ...combatant.hitPoints, current } };
};

const having = (combatant: Combatant, ...effects: EffectInput[]) =>
  effects.reduce(applyEffect, combatant);

const spend = (die: string): ScriptedAnswer => ({
  kind: 'choice',
  answer: [die],
});
const stop: ScriptedAnswer = { kind: 'choice', answer: null };

async function outside<T>(
  combatant: Combatant,
  fn: (ctx: Context, combat: Combat) => Promise<T>,
  {
    rolls = [],
    answers = [] as ScriptedAnswer[],
  }: {
    rolls?: number[];
    answers?: ScriptedAnswer[];
  } = {},
) {
  const combat = new Combat(loadedRoller(rolls), {
    decide: scriptedDecisions(answers),
  });
  const run = await combat.outside([combatant], (ctx) => fn(ctx, combat));
  if (run.status === 'failure') throw new Error(run.reason.code);
  const { combatants, value, events } = run.value;
  return { ana: combatants[0], value, events };
}

const short = (combatant: Combatant, dice?: Parameters<typeof outside>[2]) =>
  outside(combatant, (ctx, combat) => shortRest(combat, ctx, 'ana'), dice);
const long = (
  combatant: Combatant,
  options?: Parameters<typeof longRest>[3],
  dice?: Parameters<typeof outside>[2],
) =>
  outside(
    combatant,
    (ctx, combat) => longRest(combat, ctx, 'ana', options),
    dice,
  );

const names = ({ effects }: Combatant) => effects.map(({ id }) => id);

describe('the hit dice', () => {
  it('are those of all the classes, by number of faces', () => {
    const dice = hitDiceOf([
      { hitDie: 8, level: 5 },
      { hitDie: 10, level: 2 },
      { hitDie: 10, level: 3 },
    ]);
    expect(hitDiceLeft(dice)).toEqual([
      { resource: D10, faces: 10, left: 5 },
      { resource: D8, faces: 8, left: 5 },
    ]);
  });

  it('refuse an impossible die', () => {
    expect(() => hitDice({ 1: 2 })).toThrow('Invalid hit die: d1');
    expect(() => hitDice({ 2.5: 2 })).toThrow('Invalid hit die');
    expect(() => hitDice({ 8: -1 })).toThrow('maximum');
  });
});

describe('a short rest', () => {
  it('spends hit dice one by one, until the player stops', async () => {
    const { ana, value, events } = await short(person(), {
      rolls: [6, 3],
      answers: [spend(D10), spend(D8), stop],
    });
    expect(value).toMatchObject({
      value: {
        hours: 1,
        finished: true,
        dice: [
          { faces: 10, roll: 6, regained: 8 },
          { faces: 8, roll: 3, regained: 5 },
        ],
      },
    });
    expect(ana.hitPoints.current).toBe(18);
    expect(hitDiceLeft(ana.resources)).toEqual([
      { resource: D10, faces: 10, left: 1 },
    ]);
    expect(events).toMatchObject([
      { name: 'combat.healed', data: { amount: 8 } },
      { name: 'combat.healed', data: { amount: 5 } },
    ]);
  });

  it('asks nothing without wounds, or without dice left', async () => {
    expect((await short(person({}, 40))).ana.hitPoints.current).toBe(40);
    await short(person({ resources: {} }));
    const once = person({ resources: hitDice({ 8: 1 }) }, 39);
    const { value } = await short(once, { rolls: [8], answers: [spend(D8)] });
    expect(value).toMatchObject({ value: { dice: [{ regained: 1 }] } });
  });

  it('gives 1 hit point at least, and lets inspiration reroll', async () => {
    const frail = person({
      constitution: 4,
      resources: inspire(hitDice({ 8: 2 })),
    });
    const { ana, value } = await short(frail, {
      rolls: [1, 7, 2],
      answers: [spend(D8), { kind: 'reroll', answer: 0 }, spend(D8)],
    });
    expect(value).toMatchObject({
      value: {
        dice: [
          { roll: 7, regained: 4 },
          { roll: 2, regained: 1 },
        ],
      },
    });
    expect(resourceLeft(ana.resources, 'heroic-inspiration')).toBe(0);
  });

  it('keeps the inspiration that is declined', async () => {
    const { ana } = await short(
      person({ resources: inspire(hitDice({ 8: 1 })) }),
      {
        rolls: [4],
        answers: [spend(D8), { kind: 'reroll', answer: null }],
      },
    );
    expect(ana.hitPoints.current).toBe(11);
    expect(resourceLeft(ana.resources, 'heroic-inspiration')).toBe(1);
  });

  it('gives half to who is restless and exhausted', async () => {
    const plague = { id: 'plague', modifiers: { restless: true } };
    const sick = having(person({ exhaustion: 1, constitution: 10 }), plague);
    const dice = { rolls: [5, 1], answers: [spend(D10), spend(D10), stop] };
    const { value } = await short(sick, dice);
    expect(value).toMatchObject({
      value: { dice: [{ regained: 2 }, { regained: 0 }] },
    });
    const well = having(person({ constitution: 10 }), plague);
    expect((await short(well, dice)).ana.hitPoints.current).toBe(11);
  });

  it('lasts an hour, and ends what it ends', async () => {
    const hour = { amount: 1, unit: 'hour' as const };
    const tired = having(
      person({}, 40),
      { id: 'potion', until: lasting(hour) },
      { id: 'spell', until: lasting({ ...hour, amount: 3 }) },
      { id: 'stun', endsOn: ['short-rest'] },
      { id: 'curse' },
    );
    const { ana } = await short(tired);
    expect(ana.effects).toMatchObject([
      { id: 'spell', until: { seconds: 7200 } },
      { id: 'curse', until: null },
    ]);
  });

  it('is only for who is alive, conscious and out of a fight', async () => {
    const reason = async (combatant: Combatant) =>
      (await short(combatant)).value;
    expect(await reason(takeDamage(person(), 99))).toMatchObject({
      reason: { code: 'combat.dead' },
    });
    expect(await reason(takeDamage(person(), 5))).toMatchObject({
      reason: { code: 'combat.no-rest', detail: { reason: 'downed' } },
    });

    const combat = new Combat(loadedRoller([10]));
    const { state } = await combat.begin([person()]);
    combat.turn.actions.use({
      source: 'test',
      order: defineOrders(['rest']).rest,
      middleware: async (ctx) => {
        const run = await shortRest(combat, ctx, 'ana');
        expect(run).toMatchObject({ reason: { detail: { reason: 'fight' } } });
        expect(() =>
          passTime(combat, ctx, 'ana', { amount: 1, unit: 'hour' }),
        ).toThrow('turn after turn');
        await ctx.next();
      },
    });
    expect(await combat.turn.run(state)).toMatchObject({ status: 'success' });
  });
});

describe('a long rest', () => {
  it('gives everything back, but only one level of exhaustion', async () => {
    const spent = person({ exhaustion: 2 });
    const resources = Object.fromEntries(
      Object.entries(spent.resources).map(([id, one]) => [
        id,
        { ...one, current: 0 },
      ]),
    );
    const { ana, value } = await long({
      ...spent,
      resources,
      hitPoints: { max: 40, current: 5, temporary: 6 },
    });
    expect(value).toMatchObject({
      value: { hours: 8, finished: true, dice: [] },
    });
    expect(ana.hitPoints).toEqual({ max: 40, current: 40, temporary: 0 });
    expect(ana.exhaustion).toBe(1);
    expect(hitDiceLeft(ana.resources)).toHaveLength(2);
    expect(names(ana)).toEqual(['rested']);
  });

  it('waits 16 hours before the next one', async () => {
    const { value, ana } = await outside(person(), async (ctx, combat) => {
      await longRest(combat, ctx, 'ana');
      passTime(combat, ctx, 'ana', { amount: 15, unit: 'hour' });
      const early = await longRest(combat, ctx, 'ana');
      passTime(combat, ctx, 'ana', { amount: 1, unit: 'hour' });
      return [early, await longRest(combat, ctx, 'ana')];
    });
    expect(value).toMatchObject([
      { reason: { code: 'combat.no-rest', detail: { reason: 'rested' } } },
      { status: 'success' },
    ]);
    expect(ana.hitPoints.current).toBe(40);
  });

  it('is spoiled for who is restless, as long as it is exhausted', async () => {
    const plague = { id: 'plague', modifiers: { restless: true } };
    const sick = await long(having(person({ exhaustion: 1 }), plague));
    expect(sick.ana).toMatchObject({
      exhaustion: 1,
      hitPoints: { current: 5 },
    });
    const well = await long(having(person(), plague));
    expect(well.ana.hitPoints.current).toBe(40);
  });

  it('leaves the wounds and the exhaustion that an effect keeps', async () => {
    const kept = { wounds: 10, exhaustion: 1 };
    const weak = person({ exhaustion: 1 });
    const lasts = await long(having(weak, { id: 'curse', modifiers: kept }));
    expect(lasts.ana).toMatchObject({
      exhaustion: 1,
      hitPoints: { current: 30 },
    });
    const ends = await long(
      having(weak, { id: 'curse', modifiers: kept, endsOn: ['long-rest'] }),
    );
    expect(ends.ana).toMatchObject({
      exhaustion: 0,
      hitPoints: { current: 40 },
    });
  });

  it('gives nothing to who dies of what the rest brings', async () => {
    const { ana } = await outside(
      having(person(), { id: 'doom' }),
      async (ctx, combat) => {
        combat.register({
          id: 'doom',
          onEvent: {
            'long-rest': (child, _effect, { change }, id) =>
              change.call(combat, child, id, (value) => takeDamage(value, 99)),
          },
        });
        await longRest(combat, ctx, 'ana');
      },
    );
    expect(ana).toMatchObject({ dead: true, hitPoints: { current: 0 } });
    expect(names(ana)).not.toContain('rested');
  });

  it('takes 4 hours without sleep', async () => {
    const elf = having(person(), {
      id: 'trance',
      modifiers: { sleepless: true },
    });
    expect(fallAsleep(elf)).toBe(elf);
    expect((await long(elf)).value).toMatchObject({ value: { hours: 4 } });
  });
});

describe('an interrupted long rest', () => {
  it('gives a short one, then takes an hour more', async () => {
    const { value, ana } = await outside(
      person(),
      async (ctx, combat) => [
        await longRest(combat, ctx, 'ana', { interruptedAfter: 3 }),
        await longRest(combat, ctx, 'ana', { interruptedAfter: 0.5 }),
        await longRest(combat, ctx, 'ana'),
      ],
      { rolls: [6], answers: [spend(D10), stop] },
    );
    expect(value).toMatchObject([
      { value: { hours: 3, finished: false, dice: [{ regained: 8 }] } },
      { value: { hours: 0.5, finished: false, dice: [] } },
      // 8 - 3 + 1, then - 0.5 + 1.
      { value: { hours: 6.5, finished: true } },
    ]);
    expect(names(ana)).toEqual(['rested']);
  });

  it('starts again from nothing after an hour', async () => {
    const { value } = await outside(person({}, 40), async (ctx, combat) => {
      await longRest(combat, ctx, 'ana', { interruptedAfter: 0 });
      passTime(combat, ctx, 'ana', { amount: 1, unit: 'hour' });
      return longRest(combat, ctx, 'ana');
    });
    expect(value).toMatchObject({ value: { hours: 8 } });
  });

  it('is shorter than the whole', async () => {
    const message = async (interruptedAfter: number) => {
      let error = await long(person(), { interruptedAfter }).catch(
        (reason: Error) => reason,
      );
      while (error instanceof Error && error.cause instanceof Error) {
        error = error.cause;
      }
      return (error as Error).message;
    };
    const invalid = 'Invalid interruption of a rest of 8 h';
    expect(await message(8)).toBe(`${invalid}: 8`);
    expect(await message(-1)).toBe(`${invalid}: -1`);
  });
});

describe('sleep', () => {
  it('lasts until some damage, or until it is stopped', () => {
    const asleep = fallAsleep(person());
    expect(hasCondition(asleep, 'unconscious')).toBe(true);
    const awake = stopSleeping(asleep);
    expect(hasCondition(awake, 'unconscious')).toBe(false);
    expect(hasCondition(awake, 'prone')).toBe(true);
    const dead = takeDamage(person(), 99);
    expect(fallAsleep(dead)).toBe(dead);
  });

  it('ends with a blow, but not with the hit dice', async () => {
    const { value } = await outside(
      fallAsleep(person()),
      async (ctx, combat) => {
        const sleeps = () =>
          hasCondition(ctx.value.combatants['ana'], 'unconscious');
        await longRest(combat, ctx, 'ana', { interruptedAfter: 2 });
        const before = sleeps();
        const parts = [{ dice: '1', type: 'slashing' as const }];
        await combat.damage(ctx, { target: 'ana', parts });
        return [before, sleeps()];
      },
      { rolls: [6], answers: [spend(D10), stop] },
    );
    expect(value).toEqual([true, false]);
  });

  it('ends with the rest, back on its feet', async () => {
    expect(names((await long(fallAsleep(person()))).ana)).toEqual(['rested']);
    const tripped = addCondition(person(), { condition: 'prone' });
    expect(names((await long(tripped)).ana)).toContain('prone');
  });
});
