import type { Creature } from '@fdw-dnd5/character';
import {
  createEffect,
  createResource,
  hasCondition,
  lasting,
  resourceLeft,
} from '@fdw-dnd5/effects';
import {
  Pipeline,
  defineOrders,
  replay,
  type IMiddlewareContext,
} from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';
import {
  Combat,
  applyEffect,
  breathRounds,
  breatheAgain,
  createCombatant,
  currentSpeed,
  dailyNeed,
  endDay,
  exhaust,
  extinguish,
  ignite,
  isOutside,
  regainHitPoints,
  resolveDamage,
  createDamage,
  revive,
  stopBreathing,
  takeDamage,
  type CombatRefusal,
  type CombatState,
  type Combatant,
  type CombatantInput,
} from '../index.js';

/** Fire, air, hunger and thirst, in a fight and out of it. */

type Context = IMiddlewareContext<CombatState, CombatRefusal>;

const person = (
  id: string,
  {
    constitution = 14,
    ...input
  }: Partial<CombatantInput> & { constitution?: number } = {},
  more: Partial<Creature> = {},
): Combatant =>
  createCombatant({
    creature: {
      id,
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
      ...more,
    },
    hitPoints: 20,
    deathSaves: true,
    ...input,
  });

const { step } = defineOrders(['step']);

/** A fight where the first one starts; `fn` runs at each of its turns. */
async function fight(
  combatants: Combatant[],
  rolls: number[],
  fn: (combat: Combat, ctx: Context) => Promise<void> | void,
) {
  const initiatives = combatants.map((_, index) => 20 - 15 * index);
  const combat = new Combat(loadedRoller([...initiatives, ...rolls]));
  const first = combatants[0].creature.id;
  let isDone = false;
  combat.turn.actions.use({
    source: 'test',
    order: step,
    middleware: async (ctx) => {
      if (!isDone && ctx.value.turn.current === first) await fn(combat, ctx);
      isDone = true;
      await ctx.next();
    },
  });
  let { state } = await combat.begin(combatants);
  const next = async () => {
    const run = await combat.turn.run({ ...state, events: [] });
    if (run.status === 'failure') throw new Error(run.reason.code);
    state = run.value;
    return state;
  };
  return { next, combat };
}

/** What `fn` does out of a fight. */
async function outside<T>(
  combatants: Combatant[],
  rolls: number[],
  fn: (combat: Combat, ctx: Context) => Promise<T>,
) {
  const combat = new Combat(loadedRoller(rolls));
  const run = await combat.outside(combatants, (ctx) => fn(combat, ctx));
  if (run.status === 'failure') throw new Error(run.reason.code);
  return run.value;
}

describe('what an effect changes', () => {
  const slow = (combatant: Combatant, id: string, modifiers: object) =>
    applyEffect(combatant, { id, modifiers });

  it('halves the speed after the rest, or stops', () => {
    const ana = slow(person('ana', { exhaustion: 1 }), 'torpor', {
      halvesSpeed: true,
    });
    expect(currentSpeed(ana)).toBe(12);
    expect(currentSpeed(slow(ana, 'trap', { stops: true }))).toBe(0);
  });

  it('keeps some exhaustion', () => {
    const thirsty = slow(person('ana', { exhaustion: 3 }), 'thirst', {
      exhaustion: 2,
    });
    expect(exhaust(thirsty, -1).exhaustion).toBe(2);
    expect(exhaust(thirsty, -3).exhaustion).toBe(2);
    expect(exhaust(thirsty).exhaustion).toBe(4);
    const rested = slow(person('ana', { exhaustion: 1 }), 'thirst', {
      exhaustion: 2,
    });
    expect(exhaust(rested, -1).exhaustion).toBe(1);
  });

  it('keeps some wounds open', () => {
    const hurt = slow(takeDamage(person('ana'), 15), 'tincture', { wounds: 6 });
    expect(regainHitPoints(hurt, 50).hitPoints.current).toBe(14);
    const most = regainHitPoints(hurt, 9);
    expect(regainHitPoints(most, 1)).toBe(most);
  });

  it('does not keep a creature dead', () => {
    const drained = slow(person('ana'), 'tincture', { wounds: 20 });
    const dead = takeDamage(drained, 40);
    expect(dead.dead).toBe(true);
    expect(revive(dead, 5)).toMatchObject({
      dead: false,
      hitPoints: { current: 1 },
    });
    const dying = takeDamage(drained, 20);
    const back = revive({ ...dying, dead: true });
    expect(back.hitPoints.current).toBe(1);
    expect(hasCondition(back, 'unconscious')).toBe(false);
  });

  it('adds damage that a save does not halve', () => {
    const damage = createDamage(person('ana'), {
      halved: ['save'],
      parts: [
        { dice: '9', type: 'fire' },
        { dice: '5', type: 'fire' },
      ],
    });
    const [spell, oil] = damage.parts;
    const parts = [spell, { ...oil, whole: true }];
    expect(resolveDamage({ ...damage, parts })).toEqual({
      types: [{ type: 'fire', rolled: 14, taken: 9 }],
      total: 9,
    });
  });
});

describe('a fire', () => {
  it('burns at the start of each turn, until one rolls on the ground', async () => {
    const { next, combat } = await fight(
      [person('ana'), person('bo')],
      [3, 4],
      (combat, ctx) => {
        expect(ignite(combat, ctx, 'ana', 'bo')).toBe(true);
      },
    );
    await next();
    await next();
    combat.turn.actions.use({
      source: 'test',
      order: step,
      middleware: async (ctx) => {
        if (ctx.value.turn.current === 'ana') {
          const run = await extinguish(combat, ctx, 'ana');
          expect(run.status).toBe('success');
          const again = await extinguish(combat, ctx, 'ana', {
            cost: 'bonusAction',
          });
          expect(again).toMatchObject({
            reason: { code: 'combat.no-effect', detail: { id: 'ana' } },
          });
        }
        await ctx.next();
      },
    });
    const { ana } = (await next()).combatants;
    expect(ana.hitPoints.current).toBe(17);
    expect(ana.effects.map(({ id }) => id)).toEqual(['prone']);
    expect(ana.budget).toMatchObject({ action: false, bonusAction: true });
  });

  it('goes out under water, and never starts there', async () => {
    const { next, combat } = await fight([person('ana')], [], (combat, ctx) => {
      ignite(combat, ctx, 'ana');
      combat.change(ctx, 'ana', (ana) => ({ ...ana, underwater: true }));
      expect(ignite(combat, ctx, 'ana')).toBe(false);
    });
    await next();
    const { ana } = (await next()).combatants;
    expect(ana).toMatchObject({ effects: [], hitPoints: { current: 20 } });
    expect(combat.placement).toBeNull();
  });
});

describe('the breath', () => {
  it.each([
    [14, 30],
    [10, 10],
    [8, 5],
    [1, 5],
  ])('with a constitution of %i, lasts %i rounds', (constitution, rounds) => {
    expect(breathRounds(person('ana', { constitution }))).toBe(rounds);
  });

  it('runs out, then exhausts until the air is back', async () => {
    const { next, combat } = await fight(
      [person('ana', { constitution: 8, exhaustion: 1 })],
      [],
      (combat, ctx) => {
        stopBreathing(combat, ctx, 'ana');
        // Still the same breath.
        stopBreathing(combat, ctx, 'ana');
      },
    );
    const levels = [];
    let state = await next();
    for (let turn = 1; turn <= 7; turn += 1) {
      levels.push(state.combatants['ana'].exhaustion);
      if (turn < 7) state = await next();
    }
    expect(levels).toEqual([1, 1, 1, 1, 1, 2, 3]);
    const { ana } = state.combatants;
    expect(exhaust(ana, -3).exhaustion).toBe(2);

    const { combatants } = (await combat
      .outside([ana], async (ctx) => {
        breatheAgain(combat, ctx, 'ana');
        breatheAgain(combat, ctx, 'ana');
      })
      .then((run) => run.status === 'success' && run.value)) as {
      combatants: Combatant[];
    };
    expect(combatants[0]).toMatchObject({ exhaustion: 1, effects: [] });
  });

  it('is of no use to who chokes, and kills in the end', async () => {
    const { next } = await fight(
      [person('ana', { exhaustion: 4 }), person('bo')],
      [],
      (combat, ctx) => {
        stopBreathing(combat, ctx, 'ana');
        stopBreathing(combat, ctx, 'ana', { choking: true });
      },
    );
    await next();
    await next();
    const state = await next();
    expect(state.combatants['ana'].dead).toBe(true);
    expect(state.events.map(({ name }) => name)).toContain('combat.died');
    const dead = state.combatants['ana'];
    const { combatants } = await outside([dead], [], async (combat, ctx) => {
      stopBreathing(combat, ctx, 'ana', { choking: true });
      breatheAgain(combat, ctx, 'ana');
      expect(ignite(combat, ctx, 'ana')).toBe(false);
    });
    expect(combatants[0].exhaustion).toBe(6);
  });
});

describe('out of a fight', () => {
  it('nothing is paid, and what lasts is counted in seconds', async () => {
    const bless = createEffect({ id: 'bless', until: { seconds: 60 } });
    const ana = person('ana', { effects: [bless] });
    const { combatants, events, value } = await outside(
      [ana, person('bo')],
      [5],
      async (combat, ctx) => {
        expect(isOutside(ctx.value)).toBe(true);
        for (let time = 0; time < 3; time += 1) {
          await combat.spend(ctx, 'ana', 'action');
          await combat.spendAttack(ctx, 'bo');
        }
        combat.apply(ctx, 'bo', { id: 'shield', until: { seconds: 600 } });
        await combat.disengage(ctx, 'bo');
        await combat.help(ctx, 'ana', { target: 'bo', allies: ['ana'] });
        await combat.damage(ctx, {
          target: 'bo',
          parts: [{ dice: '1d8', type: 'fire' }],
        });
        return 'done';
      },
    );
    expect(value).toBe('done');
    expect(events).toEqual([
      { name: 'combat.damaged', data: { id: 'bo', amount: 5 } },
    ]);
    const [one, two] = combatants;
    expect(one.effects).toEqual([bless]);
    expect(one.budget.action).toBe(true);
    expect(two.effects.map(({ id, until }) => [id, until])).toEqual([
      ['shield', { seconds: 600 }],
      ['disengaged', { seconds: 6 }],
      ['help-attack', { seconds: 6 }],
    ]);
  });

  it('ends what acting ends, and still needs to be awake', async () => {
    const hidden = createEffect({ id: 'hidden', endsOn: ['acts'] });
    const { combatants } = await outside(
      [person('ana', { effects: [hidden] })],
      [],
      async (combat, ctx) => {
        await combat.spend(ctx, 'ana', 'action');
        combat.apply(ctx, 'ana', { id: 'sleep', conditions: ['unconscious'] });
        expect(await combat.spend(ctx, 'ana', 'action')).toMatchObject({
          reason: { code: 'combat.incapacitated' },
        });
      },
    );
    expect(combatants[0].effects.map(({ id }) => id)).toEqual([
      'sleep',
      'prone',
    ]);
  });

  it('brings the dead back, without a turn', async () => {
    const dead = takeDamage(person('ana'), 100);
    const { combatants, events } = await outside(
      [dead],
      [],
      async (combat, ctx) => {
        combat.change(ctx, 'ana', (value) => ({ ...value, dead: false }));
        expect(ctx.value.turn.current).toBeNull();
      },
    );
    expect(combatants[0].dead).toBe(false);
    expect(events).toEqual([{ name: 'combat.revived', data: { id: 'ana' } }]);
  });

  it('puts the map aside, and gives a refusal back', async () => {
    const combat = new Combat(loadedRoller([]));
    const placement = {
      pushed: () => undefined,
      unseated: () => undefined,
      distance: () => 40,
    };
    combat.placement = placement;
    const bo = person('bo');
    const run = await combat.outside([person('ana'), bo], async (ctx) => {
      expect(combat.distance(ctx.value, 'ana', 'bo')).toBeNull();
      ctx.refuse({ code: 'combat.dead', detail: { id: 'ana' } });
    });
    expect(run).toMatchObject({ reason: { code: 'combat.dead' } });
    expect(combat.placement).toBe(placement);
  });
});

describe('an event', () => {
  it('acts on the effects that wait for it, ends some, and recovers', async () => {
    const combat = new Combat(loadedRoller([12]));
    const heard: string[] = [];
    combat.register({
      id: 'fever',
      onEvent: {
        'short-rest': (_ctx, _effect, _combat, id) => {
          heard.push(`${id} short`);
        },
        'long-rest': async (ctx, { id: fever }, _combat, id) => {
          const save = await combat.save(ctx, id, {
            ability: 'constitution',
            difficulty: 13,
            against: ['poisoned'],
          });
          heard.push(`${id} ${save.status}`);
          combat.apply(ctx, id, { id: fever, data: { seen: true } });
        },
      },
    });
    const effects = [
      createEffect({ id: 'fever' }),
      createEffect({ id: 'nap', endsOn: ['short-rest'] }),
      createEffect({ id: 'unknown' }),
    ];
    const resources = {
      luck: createResource({
        max: 2,
        current: 0,
        recovers: [{ on: 'long-rest', amount: 'all' }],
      }),
    };
    const run = await combat.outside(
      [person('ana', { effects, resources }), person('bo')],
      async (ctx) => {
        await combat.happen(ctx, 'ana', 'long-rest');
        await combat.happen(ctx, 'bo', 'long-rest');
      },
    );
    if (run.status === 'failure') throw new Error(run.reason.code);
    const [ana] = run.value.combatants;
    expect(heard).toEqual(['ana short', 'ana success']);
    expect(ana.effects.map(({ id, data }) => [id, data])).toEqual([
      ['unknown', {}],
      ['fever', { seen: true }],
    ]);
    expect(resourceLeft(ana.resources, 'luck')).toBe(2);
  });

  it('does nothing to the dead, nor through a suppressed effect', async () => {
    const combat = new Combat(loadedRoller([]));
    let count = 0;
    const onEvent = { dawn: () => void (count += 1) };
    combat.register({ id: 'curse', onEvent });
    const curse = createEffect({ id: 'curse', conditions: ['blinded'] });
    const calm = createEffect({
      id: 'calm',
      modifiers: { suppresses: ['curse'] },
    });
    const dead = takeDamage(person('bo', { effects: [curse] }), 100);
    await combat.outside(
      [person('ana', { effects: [curse, calm] }), dead],
      async (ctx) => {
        await combat.happen(ctx, 'ana', 'dawn');
        await combat.happen(ctx, 'bo', 'dawn');
        expect(hasCondition(ctx.value.combatants['ana'], 'blinded')).toBe(
          false,
        );
      },
    );
    expect(count).toBe(0);
  });
});

describe('the end of a day', () => {
  /** Days in a row, and the levels of exhaustion after each. */
  async function days(
    combatant: Combatant,
    meals: [food: number, water: number][],
    rolls: number[] = [],
  ) {
    const levels: number[] = [];
    const { combatants, value } = await outside(
      [combatant],
      rolls,
      async (combat, ctx) => {
        const saves = [];
        for (const [food, water] of meals) {
          const run = await endDay(combat, ctx, 'ana', { food, water });
          if (run.status === 'failure') throw new Error(run.reason.code);
          saves.push(run.value?.result?.success ?? null);
          levels.push(ctx.value.combatants['ana'].exhaustion);
        }
        return saves;
      },
    );
    return { levels, saves: value, ana: combatants[0] };
  }

  it.each([
    ['tiny', 0.25],
    ['medium', 1],
    ['gargantuan', 64],
  ] as const)('asks for the needs of a %s creature', (size, need) => {
    expect(dailyNeed({ size })).toBe(need);
  });

  it('exhausts without water, until a day with all of it', async () => {
    const { levels, ana } = await days(person('ana'), [
      [1, 0.4],
      [1, 0],
      [1, 0.5],
    ]);
    expect(levels).toEqual([1, 2, 2]);
    expect(exhaust(ana, -1).exhaustion).toBe(2);
    const after = await days(ana, [[1, 1]]);
    expect(after.ana.effects).toEqual([]);
    expect(exhaust(after.ana, -1).exhaustion).toBe(1);
  });

  it('asks for a save with too little food', async () => {
    const { levels, saves, ana } = await days(
      person('ana'),
      [
        [0.4, 1],
        [0.4, 1],
        [0.5, 1],
        [0.4, 1],
      ],
      [15, 2, 15],
    );
    expect(saves).toEqual([true, false, null, true]);
    expect(levels).toEqual([0, 1, 1, 1]);
    expect(ana.effects[0]).toMatchObject({
      id: 'malnourished',
      modifiers: { exhaustion: 1 },
    });
    expect((await days(ana, [[1, 1]])).ana.effects).toEqual([]);
  });

  it('exhausts from the fifth day without any food', async () => {
    const fast = Array<[number, number]>(6).fill([0, 1]);
    const { levels } = await days(person('ana'), fast);
    expect(levels).toEqual([0, 0, 0, 0, 1, 2]);
    const { levels: broken, ana } = await days(person('ana'), [
      ...fast.slice(0, 4),
      [0.6, 1],
      ...fast.slice(0, 4),
    ]);
    expect(broken).toEqual(Array(9).fill(0));
    expect(ana.effects).toHaveLength(1);
  });

  it('kills in the end, and asks nothing of the dead', async () => {
    const weak = person('ana', { exhaustion: 5 });
    const { ana, levels, saves } = await days(weak, [
      [0, 0],
      [0.1, 0],
      [0.1, 0],
    ]);
    expect(ana.dead).toBe(true);
    expect(levels).toEqual([6, 6, 6]);
    expect(saves).toEqual([null, null, null]);
    expect((await days(weak, [[0.1, 0]])).ana.dead).toBe(true);
  });

  it('refuses an amount that is not one', () => {
    const combat = new Combat(loadedRoller([]));
    for (const food of [-1, NaN]) {
      expect(() =>
        endDay(combat, {} as Context, 'ana', { food, water: 1 }),
      ).toThrow('Invalid food');
    }
  });
});

it('is all in the journal', async () => {
  const combat = new Combat(loadedRoller([1, 3]));
  const pipeline = new Pipeline<CombatState, CombatRefusal>();
  pipeline.use({
    source: 'test',
    order: step,
    middleware: async (ctx) => {
      ignite(combat, ctx, 'ana');
      stopBreathing(combat, ctx, 'ana', { choking: true });
      await endDay(combat, ctx, 'ana', { food: 0.1, water: 0 });
      combat.apply(ctx, 'ana', {
        id: 'mark',
        until: lasting({ amount: 1, unit: 'round' }),
      });
    },
  });
  const { state } = await new Combat(loadedRoller([10])).begin([person('ana')]);
  const run = await pipeline.run(state);
  if (run.status === 'failure') throw new Error(run.reason.code);
  expect(replay(state, run.journal)).toEqual(run.value);
  expect(run.value.combatants['ana'].exhaustion).toBe(2);
});
