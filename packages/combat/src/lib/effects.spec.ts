import { savingThrow, type Creature } from '@fdw-dnd5/character';
import { createD20Test, d20Order, resolveD20 } from '@fdw-dnd5/core';
import {
  HEROIC_INSPIRATION,
  conditionsOf,
  createEffect,
  createResource,
  inspire,
  lasting,
  resourceLeft,
  scriptedDecisions,
  type EffectInput,
  type ScriptedAnswer,
} from '@fdw-dnd5/effects';
import { createGear, type Weapon } from '@fdw-dnd5/equipment';
import {
  Pipeline,
  after,
  before,
  defineOrders,
  replay,
  type IMiddlewareContext,
} from '@fdw-kit/pipeline';
import { loadedRoller, rollDice } from '@fdw-tgk/dice';
import {
  Combat,
  afterFight,
  applyEffect,
  combatTest,
  createCombatant,
  damageOrder,
  leftInRoll,
  reactInRoll,
  spendInRoll,
  startOrder,
  statusOf,
  takeDamage,
  type AttackRequest,
  type CombatRefusal,
  type CombatState,
  type CombatantInput,
  type EffectDefinition,
} from '../index.js';

/** The effects of a fight, tried with those of the rules. */

type Context = IMiddlewareContext<CombatState, CombatRefusal>;

const creature = (id: string): Creature => ({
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
});
const claw: Weapon = {
  id: 'claw',
  category: 'simple',
  ranged: false,
  damage: '1d8',
  damageType: 'slashing',
  properties: ['natural'],
};
const gear = createGear({ weapons: [claw] });

const fighter = (id: string, input: Partial<CombatantInput> = {}) =>
  createCombatant({ creature: creature(id), gear, hitPoints: 20, ...input });
const having = (id: string, ...effects: EffectInput[]) =>
  fighter(id, { effects: effects.map(createEffect) });

function setUp(rolls: number[], answers: ScriptedAnswer[] = []) {
  return new Combat(loadedRoller(rolls), {
    decide: scriptedDecisions(answers),
  });
}

/** A fight in the order given: every initiative is the same. */
async function begin(...combatants: ReturnType<typeof fighter>[]) {
  const initiative = new Combat(() => 10);
  return (await initiative.begin(combatants)).state;
}

const { step } = defineOrders(['step']);

async function play(state: CombatState, fn: (ctx: Context) => Promise<void>) {
  const pipeline = new Pipeline<CombatState, CombatRefusal>();
  pipeline.use({ source: 'test', order: step, middleware: fn });
  const result = await pipeline.run(state);
  if (result.status === 'failure') throw new Error(result.reason.code);
  expect(replay(state, result.journal)).toEqual(result.value);
  return result.value;
}

const claws: AttackRequest = {
  attacker: 'ana',
  target: 'bo',
  weapon: 'claw',
  distance: 5,
  cost: null,
};

async function attack(
  combat: Combat,
  state: CombatState,
  request: Partial<AttackRequest> = {},
) {
  let made!: Awaited<ReturnType<Combat['attack']>>;
  const after = await play(state, async (ctx) => {
    made = await combat.attack(ctx, { ...claws, ...request });
  });
  if (made.status === 'failure') throw new Error(made.reason.code);
  return { attack: made.value, state: after };
}

async function turn(combat: Combat, state: CombatState) {
  const result = await combat.turn.run({ ...state, events: [] });
  if (result.status === 'failure') throw new Error(result.reason.code);
  return result.value;
}

const names = (state: CombatState, id: string) =>
  state.combatants[id].effects.map((effect) => effect.id);

const bless: EffectDefinition = {
  id: 'bless',
  onTest: {
    apply: (ctx, _effect, { roller }) => {
      if (ctx.value.kind === 'check') return;
      const { total } = rollDice('1d4', roller);
      ctx.update((draft) => {
        draft.bonuses.push({ label: 'bless', value: total });
      });
    },
  },
};

const shield: EffectDefinition = {
  id: 'shield-ready',
  onAttacked: {
    apply: async (ctx, _effect, combat) => {
      const { test: made } = ctx.value.pending;
      const target = made?.target?.id as string;
      if (!made?.result?.success) return;
      if (!(await combat.react(ctx, target, 'shield'))) return;
      combat.apply(ctx, target, {
        id: 'shield',
        until: lasting({ amount: 1, unit: 'round' }),
        modifiers: { armorClass: 5 },
      });
      ctx.update(({ pending }) => {
        const { test } = pending;
        if (!test) return;
        test.difficulty = (test.difficulty ?? 0) + 5;
        test.result = resolveD20(test);
      });
    },
  },
};

describe('an effect with a definition', () => {
  it('acts on the tests of its bearer only, once whoever cast it', async () => {
    const combat = setUp([3, 7, 5, 9]).register(bless);
    const state = await begin(
      having('ana', { id: 'bless', source: 'x' }, { id: 'bless', source: 'y' }),
      fighter('bo'),
    );
    const hit = await attack(combat, state);
    expect(hit.attack.test?.bonuses).toContainEqual({
      label: 'bless',
      value: 3,
    });
    expect(hit.attack.test?.result).toMatchObject({ total: 10, success: true });

    const back = { attacker: 'bo', target: 'ana' };
    const missed = await attack(combat, hit.state, back);
    expect(missed.attack.test?.result?.total).toBe(9);
  });

  it('is registered once, and can be forgotten', async () => {
    const combat = setUp([9]).register(bless);
    expect(() => combat.register(bless)).toThrow('already registered');
    combat.unregister('bless');
    const state = await begin(having('ana', { id: 'bless' }), fighter('bo'));
    const { attack: made } = await attack(combat, state);
    expect(made.test?.result?.total).toBe(9);
    expect(combat.register(bless)).toBe(combat);
  });

  it('acts at each moment, for the creature concerned', async () => {
    const seen: string[] = [];
    const see = (moment: string) => ({
      apply: (_ctx: unknown, { source }: { source: string | null }) => {
        seen.push(`${moment} ${source}`);
      },
    });
    const combat = setUp([15, 5, 4]).register({
      id: 'watch',
      onTest: see('test'),
      onTargeted: see('targeted'),
      onDamageDealt: see('dealt'),
      onDamageTaken: see('taken'),
      onHealed: see('healed'),
      onAttack: see('attack'),
      onAttacked: see('attacked'),
      onTurnStart: see('start'),
      onTurnEnd: see('end'),
    });
    let state = await begin(
      having('ana', { id: 'watch', source: 'A' }),
      having('bo', { id: 'watch', source: 'B' }),
    );
    ({ state } = await attack(combat, state));
    state = await play(state, async (ctx) => {
      await combat.heal(ctx, { target: 'bo', dice: '1d6' });
      // Nobody deals this damage, and nobody is the target of a save.
      await combat.damage(ctx, {
        target: 'bo',
        attacker: 'trap',
        parts: [{ dice: '1d6', type: 'fire', rolls: [1] }],
      });
      const { creature: ana } = ctx.value.combatants['ana'];
      await combat.test(
        ctx,
        combatTest(ctx.value.combatants['ana'], {
          ...savingThrow(ana, 'wisdom'),
          automatic: 'success',
        }),
      );
    });
    await turn(combat, state);
    expect(seen).toEqual([
      'attack A',
      'test A',
      'targeted B',
      'attacked B',
      'dealt A',
      'taken B',
      'healed B',
      'taken B',
      'test A',
      'start A',
      'end A',
    ]);
  });

  it('goes where it says', async () => {
    const combat = setUp([15, 5]).register({
      id: 'brutal',
      onDamageDealt: {
        order: after(damageOrder.roll),
        apply: (ctx) =>
          ctx.update((draft) => {
            draft.parts[0].rolls = [8];
          }),
      },
    });
    const state = await begin(having('ana', { id: 'brutal' }), fighter('bo'));
    const { attack: made } = await attack(combat, state);
    expect(made.damage?.result?.total).toBe(8);
  });
});

describe('a reaction', () => {
  const ready = async () =>
    begin(fighter('ana'), having('bo', { id: 'shield-ready' }));

  it('is offered, paid, and changes the attack under way', async () => {
    const combat = setUp([12], [{ kind: 'reaction', answer: true }]);
    combat.register(shield);
    const { attack: made, state } = await attack(combat, await ready());
    expect(made.test?.result?.success).toBe(false);
    expect(made.damage).toBeNull();
    const { budget, hitPoints } = state.combatants['bo'];
    expect(budget.reaction).toBe(false);
    expect(hitPoints.current).toBe(20);

    // Its armor class stays up, and there is no second reaction.
    const again = await attack(setUp([14]).register(shield), state);
    expect(again.attack.test?.difficulty).toBe(15);
    const hit = await attack(setUp([19, 4]).register(shield), state);
    expect(hit.attack.damage?.result?.total).toBe(4);
  });

  it('may be declined', async () => {
    const combat = setUp([12, 4], [{ kind: 'reaction', answer: null }]);
    const { state } = await attack(combat.register(shield), await ready());
    expect(state.combatants['bo'].hitPoints.current).toBe(16);
    expect(state.combatants['bo'].budget.reaction).toBe(true);
  });

  it('may refuse the attack, which is then undone', async () => {
    const combat = setUp([12]).register({
      id: 'untouchable',
      onAttacked: {
        apply: (ctx) =>
          ctx.refuse({ code: 'combat.prevented', detail: { by: 'magic' } }),
      },
    });
    const state = await begin(
      fighter('ana'),
      having('bo', { id: 'untouchable' }),
    );
    await play(state, async (ctx) => {
      expect(await combat.attack(ctx, claws)).toMatchObject({
        reason: { code: 'combat.prevented' },
      });
      expect(ctx.value).toEqual(state);
    });
  });

  it('answers an attack, which has a target', async () => {
    const state = await begin(fighter('ana'), fighter('bo'));
    const test = combatTest(state.combatants['ana'], {
      ...createD20Test({
        kind: 'attack',
        creature: 'ana',
        ability: 'strength',
        difficulty: 10,
      }),
      skill: null,
    });
    await expect(
      play(state, async (ctx) => {
        await setUp([12]).strike(ctx, test);
      }),
    ).rejects.toMatchObject({
      cause: { message: 'An attack needs a target' },
    });
  });

  it('is used once in the middle of a roll, and paid with it', async () => {
    const used: boolean[] = [];
    const combat = setUp([15, 7], [{ kind: 'reaction', answer: true }]);
    combat.register({
      id: 'uncanny-dodge',
      onDamageTaken: {
        apply: async (ctx, { id }, { decide }) => {
          const { target } = ctx.value.bearers;
          used.push(await reactInRoll(ctx, target, id, decide));
          used.push(await reactInRoll(ctx, target, id, decide));
          ctx.update((draft) => {
            draft.halved.push(id);
          });
        },
      },
    });
    const { state } = await attack(
      combat,
      await begin(fighter('ana'), having('bo', { id: 'uncanny-dodge' })),
    );
    expect(used).toEqual([true, false]);
    expect(state.combatants['bo'].hitPoints.current).toBe(17);
    expect(state.combatants['bo'].budget.reaction).toBe(false);
  });

  it('may be declined in the middle of a roll', async () => {
    const combat = setUp([15, 7], [{ kind: 'reaction', answer: null }]);
    let used: boolean | undefined;
    combat.register({
      id: 'uncanny-dodge',
      onDamageTaken: {
        apply: async (ctx, { id }, { decide }) => {
          used = await reactInRoll(ctx, ctx.value.bearers.target, id, decide);
        },
      },
    });
    const { state } = await attack(
      combat,
      await begin(fighter('ana'), having('bo', { id: 'uncanny-dodge' })),
    );
    expect(used).toBe(false);
    expect(state.combatants['bo'].budget.reaction).toBe(true);
  });
});

describe('the resources', () => {
  const breath = createResource({
    max: 1,
    recovers: [{ on: 'turn-start', amount: 'all', recharge: 5 }],
  });

  it('are used up, then refused', async () => {
    const combat = setUp([]);
    const state = await begin(fighter('ana', { resources: { breath } }));
    await play(state, async (ctx) => {
      expect((await combat.use(ctx, 'ana', 'breath')).status).toBe('success');
      expect(await combat.use(ctx, 'ana', 'breath')).toMatchObject({
        status: 'failure',
        reason: {
          code: 'combat.no-resource',
          detail: { resource: 'breath', left: 0 },
        },
      });
    });
  });

  it('recharge at the start of the turn', async () => {
    const empty = { ...breath, current: 0 };
    const state = await begin(fighter('ana', { resources: { breath: empty } }));
    const failed = await turn(setUp([4]), state);
    expect(resourceLeft(failed.combatants['ana'].resources, 'breath')).toBe(0);
    const { combatants } = await turn(setUp([5]), failed);
    expect(resourceLeft(combatants['ana'].resources, 'breath')).toBe(1);
  });

  it('do not recharge for who dies as its turn starts', async () => {
    const empty = { ...breath, current: 0 };
    const combat = setUp([]);
    combat.turn.start.use({
      source: 'test',
      order: before(startOrder.refresh),
      middleware: async (ctx) => {
        combat.change(ctx, 'ana', (ana) => takeDamage(ana, 20));
        await ctx.next();
      },
    });
    const { combatants } = await turn(
      combat,
      await begin(fighter('ana', { resources: { breath: empty } })),
    );
    expect(combatants['ana'].dead).toBe(true);
    expect(resourceLeft(combatants['ana'].resources, 'breath')).toBe(0);
  });

  it('are counted for each creature', () => {
    const ana = statusOf(fighter('ana', { resources: { breath } }));
    const spent = [
      { creature: 'bo', resource: 'breath', amount: 1 },
      { creature: 'ana', cost: 'reaction' as const },
      { creature: 'ana', resource: 'dice', amount: 1 },
    ];
    expect(leftInRoll({ spent }, ana, 'breath')).toBe(1);
  });

  it('are counted while a roll goes on, and paid after it', async () => {
    const dice = createResource({ max: 2 });
    const left: number[] = [];
    const combat = setUp([10]).register({
      id: 'precise',
      onTest: {
        order: after(d20Order.roll),
        apply: (ctx) => {
          const { roller } = ctx.value;
          spendInRoll(ctx, roller, 'dice');
          left.push(leftInRoll(ctx.value, roller, 'dice'));
          expect(() => spendInRoll(ctx, roller, 'dice', 2)).toThrow(
            'Not enough of "dice": 1 of 2',
          );
        },
      },
    });
    const state = await begin(
      fighter('ana', {
        resources: { dice },
        effects: [createEffect({ id: 'precise' })],
      }),
    );
    const next = await play(state, async (ctx) => {
      const ana = ctx.value.combatants['ana'];
      const save = savingThrow(ana.creature, 'wisdom');
      await combat.test(ctx, combatTest(ana, save));
    });
    expect(left).toEqual([1]);
    expect(resourceLeft(next.combatants['ana'].resources, 'dice')).toBe(1);
  });
});

describe('Heroic Inspiration', () => {
  const inspired = (id: string) => fighter(id, { resources: inspire({}) });
  const has = (state: CombatState, id: string) =>
    resourceLeft(state.combatants[id].resources, HEROIC_INSPIRATION);

  it('rerolls the d20, and the new roll counts', async () => {
    const combat = setUp([3, 15, 4], [{ kind: 'reroll', answer: 0 }]);
    const { attack: made, state } = await attack(
      combat,
      await begin(inspired('ana'), fighter('bo')),
    );
    expect(made.test?.rolls).toEqual([15]);
    expect(made.test?.result?.success).toBe(true);
    // No question for the damage: it is gone.
    expect(has(state, 'ana')).toBe(0);
  });

  it('rerolls one die only of an advantage', async () => {
    const combat = setUp([3, 5, 12, 4], [{ kind: 'reroll', answer: 1 }]);
    const { attack: made } = await attack(
      combat,
      await begin(inspired('ana'), fighter('bo')),
      { situation: { advantage: ['hidden'] } },
    );
    expect(made.test?.rolls).toEqual([3, 12]);
  });

  it('may be kept for the damage', async () => {
    const combat = setUp(
      [15, 1, 8],
      [
        { kind: 'reroll', answer: null },
        { kind: 'reroll', answer: 0 },
      ],
    );
    const { attack: made, state } = await attack(
      combat,
      await begin(inspired('ana'), fighter('bo')),
    );
    expect(made.damage?.result?.total).toBe(8);
    expect(has(state, 'ana')).toBe(0);
  });

  it('is not offered for dice shared by several targets', async () => {
    const combat = setUp([]);
    const state = await begin(inspired('ana'), fighter('bo'));
    await play(state, async (ctx) => {
      const { status } = await combat.damage(ctx, {
        target: 'bo',
        attacker: 'ana',
        parts: [{ dice: '1d6', type: 'fire', rolls: [2] }],
      });
      expect(status).toBe('success');
    });
  });

  it('is paid for an initiative too', async () => {
    const combat = setUp([2, 19, 10], [{ kind: 'reroll', answer: 0 }]);
    const { state } = await combat.begin([inspired('ana'), fighter('bo')]);
    expect(state.turn.current).toBe('ana');
    expect(has(state, 'ana')).toBe(0);
  });
});

describe('how an effect ends', () => {
  const hold: EffectInput = {
    id: 'hold-person',
    source: 'bo',
    until: lasting({ amount: 1, unit: 'minute' }),
    conditions: ['paralyzed'],
    save: { ability: 'wisdom', difficulty: 13, phase: 'end' },
  };

  it('with a save made again each turn', async () => {
    let state = await begin(having('ana', hold));
    state = await turn(setUp([12]), state);
    expect(names(state, 'ana')).toEqual(['hold-person']);
    state = await turn(setUp([13]), state);
    expect(names(state, 'ana')).toEqual([]);
  });

  it('with a save at the start of the turn, before the actions', async () => {
    const save = { ability: 'wisdom', difficulty: 13, phase: 'start' } as const;
    const combat = setUp([13]);
    let during: string[] | undefined;
    combat.turn.actions.use({
      source: 'test',
      order: step,
      middleware: async (ctx) => {
        during = names(ctx.value, 'ana');
      },
    });
    await turn(combat, await begin(having('ana', { ...hold, save })));
    expect(during).toEqual([]);
  });

  it('crashes when its save is not resolved', async () => {
    const combat = setUp([13]);
    combat.pipelines.test.use({
      source: 'test',
      order: after(d20Order.roll, 2),
      middleware: async () => undefined,
    });
    await expect(
      turn(combat, await begin(having('ana', hold))),
    ).rejects.toThrow('Middleware failed');
  });

  it('after its rounds, counted from the turn it starts in', async () => {
    const combat = setUp([]);
    let state = await begin(fighter('ana'), fighter('bo'));
    state = await play(state, async (ctx) => {
      combat.apply(ctx, 'bo', {
        id: 'slowed',
        until: lasting({ amount: 2, unit: 'round' }),
      });
    });
    const rounds: number[] = [];
    while (names(state, 'bo').length > 0) {
      rounds.push(state.turn.round);
      state = await turn(combat, state);
    }
    // Two whole rounds, then it ends at the start of the turn of ana.
    expect(rounds).toEqual([1, 1, 2, 2, 3]);
  });

  it('after an attack, or the damage dealt or taken', async () => {
    const ending = (event: string): EffectInput => ({
      id: event,
      endsOn: [event],
    });
    const all = ['attacks', 'deals-damage', 'takes-damage'].map(ending);
    const state = await begin(having('ana', ...all), having('bo', ...all));
    const missed = await attack(setUp([2]), state);
    expect(names(missed.state, 'ana')).toEqual([
      'deals-damage',
      'takes-damage',
    ]);
    expect(names(missed.state, 'bo')).toHaveLength(3);
    const hit = await attack(setUp([15, 3]), state);
    expect(names(hit.state, 'ana')).toEqual(['takes-damage']);
    expect(names(hit.state, 'bo')).toEqual(['attacks', 'deals-damage']);
  });

  it('gives Invisibility its advantage for the attack that ends it', async () => {
    const state = await begin(
      having('ana', {
        id: 'invisibility',
        conditions: ['invisible'],
        endsOn: ['attacks', 'deals-damage'],
      }),
      fighter('bo'),
    );
    const { attack: made, state: next } = await attack(setUp([2, 3]), state);
    expect(made.test?.advantage).toEqual(['invisible']);
    expect(conditionsOf(next.combatants['ana'])).toEqual([]);
  });
});

describe('before and after the fight', () => {
  it('counts in turns from the source, or from the bearer', async () => {
    const until = lasting({ amount: 1, unit: 'minute' });
    const { combatants } = await begin(
      having('ana', { id: 'a', source: 'bo', until }),
      having('bo', { id: 'b', source: 'far', until }, { id: 'c', until }),
    );
    const ends = Object.values(combatants).flatMap(({ effects }) =>
      effects.map((effect) => effect.until),
    );
    expect(ends).toEqual(
      ['bo', 'bo', 'bo'].map((id) => ({ id, round: 11, phase: 'start' })),
    );
  });

  it('counts in seconds again, with a new budget', async () => {
    const state = await begin(
      having('ana', { id: 'bless', until: { seconds: 60 } }),
    );
    const later = { ...state, turn: { ...state.turn, round: 4 } };
    const ana = state.combatants['ana'];
    later.combatants = {
      ana: {
        ...applyEffect(ana, {
          id: 'shield',
          until: { id: 'ana', round: 4, phase: 'end' },
        }),
        dodging: true,
        budget: { ...ana.budget, action: false },
      },
    };
    const [after] = afterFight(later);
    expect(after.effects).toMatchObject([
      { id: 'bless', until: { seconds: 42 } },
    ]);
    expect(after.dodging).toBe(false);
    expect(after.budget.action).toBe(true);
  });

  it('applies to its bearer when nobody plays any more', async () => {
    const state = await begin(fighter('ana'));
    const over = { ...state, turn: { ...state.turn, current: null } };
    const next = await play(over, async (ctx) => {
      setUp([]).apply(ctx, 'ana', { id: 'bless', until: { seconds: 6 } });
    });
    expect(next.combatants['ana'].effects[0].until).toMatchObject({
      id: 'ana',
      round: 2,
    });
  });
});
