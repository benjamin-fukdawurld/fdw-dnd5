import type { Creature, Spellcasting } from '@fdw-dnd5/character';
import {
  Combat,
  concentrationOf,
  createCombatant,
  endConcentration,
  type CombatRefusal,
  type CombatState,
  type Combatant,
  type CombatantInput,
  type Context,
} from '@fdw-dnd5/combat';
import {
  createResource,
  declineAll,
  resourceLeft,
  type Decide,
  type EffectInput,
} from '@fdw-dnd5/effects';
import { Pipeline, defineOrders, replay } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';
import {
  Magic,
  readiedOf,
  spellSlots,
  spellSlotsOf,
  type Casting,
  type Spell,
  type Spells,
} from '../index.js';

/** The spells cast as a reaction, over several turns, or held for later. */

const base = {
  school: 'abjuration',
  classes: ['wizard'],
  range: 60,
  components: { verbal: true },
} as const;
const MINUTE = { amount: 1, unit: 'minute' } as const;
const fire = (dice: string, more?: string) => [
  { dice, more, type: 'fire' as const },
];

const SPELLS: Spells = Object.fromEntries(
  Object.entries<Omit<Spell, 'id'>>({
    bolt: { ...base, level: 0, attack: 'ranged', damage: fire('1d10') },
    burst: {
      ...base,
      level: 1,
      damage: fire('4'),
    },
    thought: { ...base, level: 1, components: {}, damage: fire('4') },
    darts: {
      ...base,
      level: 1,
      targets: { count: 3, repeat: true },
      damage: fire('2'),
    },
    screen: {
      ...base,
      level: 1,
      time: 'reaction',
      trigger: { on: 'hit', spells: ['darts'] },
      range: 'self',
      duration: { turn: 'start' },
      effect: { modifiers: { armorClass: 5 } },
    },
    wince: {
      ...base,
      level: 0,
      time: 'reaction',
      trigger: { on: 'hit' },
      range: 'self',
    },
    // At who strikes, from close.
    sting: {
      ...base,
      level: 0,
      time: 'reaction',
      trigger: { on: 'hit' },
      range: 20,
      damage: fire('1'),
    },
    riposte: {
      ...base,
      level: 1,
      time: 'reaction',
      trigger: { on: 'hurt' },
      targets: { seen: true },
      damage: fire('3', '3'),
    },
    counter: {
      ...base,
      level: 3,
      time: 'reaction',
      trigger: { on: 'casting' },
      save: { ability: 'constitution' },
      counters: true,
    },
    heckle: {
      ...base,
      level: 0,
      time: 'reaction',
      trigger: { on: 'casting' },
    },
    unravel: { ...base, level: 3, dispels: true },
    ward: {
      ...base,
      level: 1,
      concentration: true,
      duration: MINUTE,
      targets: { count: 2 },
      effect: { modifiers: { armorClass: 2 } },
    },
    curse: { ...base, level: 5, effect: {} },
    sense: {
      ...base,
      level: 1,
      ritual: true,
      range: 'self',
      duration: MINUTE,
      effect: {},
    },
    study: {
      ...base,
      level: 1,
      time: MINUTE,
      damage: fire('5'),
    },
    word: { ...base, level: 1, time: 'bonusAction', range: 'self' },
  }).map(([id, spell]) => [id, { id, ...spell }]),
);

const creature = (id: string, spellcasting?: Spellcasting[]): Creature => ({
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
  ...(spellcasting && { spellcasting }),
});
const mage = (
  id: string,
  spells: string[],
  {
    casting,
    ...input
  }: Partial<CombatantInput> & { casting?: Partial<Spellcasting> } = {},
) =>
  createCombatant({
    creature: creature(id, [
      {
        id: 'wizard',
        ability: 'intelligence',
        cantrips: spells.filter((spell) => SPELLS[spell]?.level === 0),
        prepared: spells.filter((spell) => SPELLS[spell]?.level !== 0),
        ...casting,
      },
    ]),
    hitPoints: 40,
    deathSaves: true,
    resources: spellSlots([{ progression: 'full', level: 5 }]),
    ...input,
  });

const { step } = defineOrders(['step']);
type Ctx = Context<CombatState>;

/** Says yes to every reaction, and picks the option asked for. */
const willing =
  (option?: string): Decide =>
  (kind, question) => {
    if (kind === 'reaction') return true as never;
    const { options = [] } = question as { options?: string[] };
    return (
      kind === 'choice' && option && options.includes(option) ? [option] : null
    ) as never;
  };

async function scene(
  combatants: Combatant[],
  rolls: number[] = [],
  decide: Decide = willing(),
) {
  const asked: string[] = [];
  const magic = new Magic(
    new Combat(loadedRoller(rolls), {
      decide: (kind, question, signal) => {
        asked.push(`${question.creature} ${kind} ${question.source}`);
        return decide(kind, question, signal);
      },
    }),
    SPELLS,
  );
  const { combat } = magic;
  let { state } = await new Combat(() => 10).begin(combatants);
  const play = async <T>(fn: (ctx: Ctx) => Promise<T>): Promise<T> => {
    let value!: T;
    const pipeline = new Pipeline<CombatState, CombatRefusal>();
    pipeline.use({
      source: 'test',
      order: step,
      middleware: async (ctx) => {
        value = await fn(ctx);
      },
    });
    const run = await pipeline.run(state);
    if (run.status === 'failure') throw new Error(run.reason.code);
    expect(replay(state, run.journal)).toEqual(run.value);
    expect(Object.values(run.value.pending)).toEqual(Array(7).fill(null));
    state = run.value;
    return value;
  };
  return {
    magic,
    asked,
    play,
    state: () => state,
    left: (id: string) => state.combatants[id].hitPoints.current,
    slots: (id: string) =>
      spellSlotsOf(state.combatants[id].resources).map(({ left }) => left),
    names: (id: string) => state.combatants[id].effects.map((one) => one.id),
    cast: (id: string, ...rest: Rest): Promise<Casting> =>
      play(async (ctx) => {
        const run = await magic.cast(ctx, id, ...rest);
        if (run.status === 'failure') throw new Error(run.reason.code);
        return run.value;
      }),
    attack: () =>
      play(async (ctx) => {
        const run = await combat.attack(ctx, {
          attacker: 'ana',
          target: 'bo',
          weapon: 'unarmed-strike',
          distance: 5,
          cost: null,
        });
        if (run.status === 'failure') throw new Error(run.reason.code);
        return run.value;
      }),
    turn: async (count = 1) => {
      for (let index = 0; index < count; index += 1) {
        const run = await combat.turn.run({ ...state, events: [] });
        if (run.status === 'failure') throw new Error(run.reason.code);
        state = run.value;
      }
    },
  };
}
type Rest =
  Parameters<Magic['cast']> extends [unknown, unknown, ...infer R] ? R : never;
const bo = { targets: [{ id: 'bo', distance: 30 }] };

describe('a spell against a hit', () => {
  it('raises the armor class, the hit included', async () => {
    const { attack, state, slots, left, asked } = await scene(
      [mage('ana', []), mage('bo', ['screen'])],
      [12, 14, 19],
    );
    // 12 + 0 + 2 against 10, then 15.
    const { test, damage } = await attack();
    expect(test).toMatchObject({ difficulty: 15, result: { success: false } });
    expect(damage).toBeNull();
    expect(slots('bo')).toEqual([3, 3, 2]);
    expect(state().combatants['bo'].budget.reaction).toBe(false);
    // It stays up, and there is no other reaction.
    expect((await attack()).test?.result?.success).toBe(true);
    expect((await attack()).test?.difficulty).toBe(15);
    expect(left('bo')).toBeLessThan(40);
    expect(asked).toEqual(['bo reaction screen', 'bo choice screen']);
  });

  it('also answers the attack of a spell, and what needs no roll', async () => {
    const { cast, left, names, turn } = await scene(
      [mage('ana', ['bolt', 'darts']), mage('bo', ['screen'])],
      [9],
    );
    const { outcomes } = await cast('ana', 'bolt', bo);
    expect(outcomes[0]).toMatchObject({ affected: false, damage: null });
    expect(left('bo')).toBe(40);
    await turn(2);
    await cast('ana', 'darts', bo);
    expect(names('bo')).toEqual(['slot-used', 'screen']);
  });

  it('may be cast at who strikes, if it is within range', async () => {
    for (const [distance, wounds] of [
      [30, 0],
      [20, 1],
    ]) {
      const { cast, left } = await scene(
        [mage('ana', ['bolt']), mage('bo', ['sting'])],
        [15, 2],
      );
      await cast('ana', 'bolt', { targets: [{ id: 'bo', distance }] });
      expect(left('ana')).toBe(40 - wounds);
    }
  });

  it('is not offered to who cannot cast it, nor for a miss', async () => {
    const mute: EffectInput = { id: 'gag', modifiers: { mute: true } };
    for (const [input, roll] of [
      [{ resources: {} }, 15],
      [{ effects: [{ ...full, ...mute }] }, 15],
      [{ effects: [{ ...full, id: 'slot-used' }] }, 15],
      [{}, 2],
    ] as const) {
      const { attack, asked } = await scene(
        [mage('ana', []), mage('bo', ['screen'], input as object)],
        [roll],
      );
      await attack();
      expect(asked).toEqual([]);
    }
  });

  it('may be declined, for another one that changes nothing', async () => {
    const { attack, left, asked } = await scene(
      [mage('ana', []), mage('bo', ['screen', 'wince', 'unknown'])],
      [15],
      (kind, { source }) =>
        (kind === 'reaction' && source === 'wince' ? true : null) as never,
    );
    expect((await attack()).test?.difficulty).toBe(10);
    expect(left('bo')).toBe(39);
    // The cantrips come first.
    expect(asked).toEqual(['bo reaction wince']);
  });
});

const full = {
  source: null,
  until: null,
  endsOn: [],
  save: null,
  potency: 0,
  conditions: [],
  modifiers: {},
  data: {},
};

describe('a spell against who hurts', () => {
  it('is cast at it, with the slot chosen', async () => {
    const { attack, left, slots, asked } = await scene(
      [mage('ana', []), mage('bo', ['riposte'])],
      [15],
      willing('spell-slot:3'),
    );
    await attack();
    expect(left('bo')).toBe(39);
    expect(left('ana')).toBe(31);
    expect(slots('bo')).toEqual([4, 3, 1]);
    expect(asked).toEqual(['bo reaction riposte', 'bo choice riposte']);
  });

  it('is free first, for a spell that is', async () => {
    const { attack, left, slots, state } = await scene(
      [
        mage('ana', []),
        mage('bo', ['riposte'], {
          casting: { free: { riposte: 'gift' } },
          resources: {
            ...spellSlots([{ progression: 'full', level: 5 }]),
            gift: createResource({ max: 1 }),
          },
        }),
      ],
      [15],
    );
    await attack();
    expect(left('ana')).toBe(37);
    expect(slots('bo')).toEqual([4, 3, 2]);
    expect(resourceLeft(state().combatants['bo'].resources, 'gift')).toBe(0);
  });

  it('is not for its own wounds, nor for those of nobody', async () => {
    const { play, magic, asked } = await scene([
      mage('ana', []),
      mage('bo', ['riposte']),
    ]);
    await play(async (ctx) => {
      for (const attacker of ['bo', null, 'trap']) {
        await magic.combat.damage(ctx, {
          target: 'bo',
          attacker,
          parts: [{ dice: '2', type: 'fire' }],
        });
      }
    });
    expect(asked).toEqual([]);
  });

  it('needs its target within range', async () => {
    const { cast, asked } = await scene(
      [mage('ana', ['burst']), mage('bo', ['riposte'])],
      [],
    );
    await cast('ana', 'burst', { targets: [{ id: 'bo', distance: 60 }] });
    expect(asked).toHaveLength(2);
    const far = await scene([mage('ana', []), mage('bo', ['riposte'])], [15]);
    await far.play(async (ctx) => {
      // From where only the game knows.
      far.magic.map = {
        line: () => ({ distance: 90 }),
        around: () => [],
        shields: () => false,
        spellOf: () => null,
        end: () => undefined,
        areasOf: () => [],
        near: () => null,
        attack: () => null,
        dispel: () => undefined,
      };
      await far.magic.combat.attack(ctx, {
        attacker: 'ana',
        target: 'bo',
        weapon: 'unarmed-strike',
        distance: 5,
      });
    });
    expect(far.asked).toEqual([]);
  });
});

describe('a spell against a casting', () => {
  it('wastes the action, not the slot', async () => {
    const { cast, left, slots, state } = await scene(
      [mage('ana', ['burst', 'word']), mage('bo', ['counter'])],
      [5],
    );
    const { counteredBy, outcomes } = await cast('ana', 'burst', bo);
    expect(counteredBy).toBe('bo');
    expect(outcomes).toEqual([]);
    expect(left('bo')).toBe(40);
    expect(slots('ana')).toEqual([4, 3, 2]);
    expect(slots('bo')).toEqual([4, 3, 1]);
    expect(state().combatants['ana'].budget.action).toBe(false);
    // The slot is still there for this turn.
    expect((await cast('ana', 'word')).way).toBe('slot');
  });

  it('does nothing if the caster resists', async () => {
    const { cast, left, slots } = await scene(
      [mage('ana', ['burst']), mage('bo', ['counter'])],
      [18],
    );
    expect(await cast('ana', 'burst', bo)).not.toHaveProperty('counteredBy');
    expect(left('bo')).toBe(36);
    expect(slots('ana')).toEqual([3, 3, 2]);
  });

  it('takes the use of a free spell all the same', async () => {
    const { cast, state } = await scene(
      [
        mage('ana', ['burst'], {
          casting: { free: { burst: 'gift' } },
          resources: { gift: createResource({ max: 1 }) },
        }),
        mage('bo', ['counter']),
      ],
      [5],
    );
    await cast('ana', 'burst', { ...bo, free: true });
    expect(resourceLeft(state().combatants['ana'].resources, 'gift')).toBe(0);
  });

  it('cannot be countered with a second slot, but by an ally', async () => {
    const trio = (...cy: string[]) => [
      mage('ana', ['burst', 'counter']),
      mage('bo', ['counter']),
      mage('cy', cy),
    ];
    const alone = await scene(trio(), [5]);
    expect(await alone.cast('ana', 'burst', bo)).toHaveProperty('counteredBy');
    expect(alone.asked.some((line) => line.startsWith('ana'))).toBe(false);

    const answers: Record<string, boolean> = { bo: true, cy: false };
    const helped = await scene(trio('counter'), [5], (kind, question) => {
      const { creature: who, target } = question as {
        creature: string;
        target?: string;
      };
      answers['cy'] = target === 'bo';
      return (kind === 'reaction' && answers[who] ? true : null) as never;
    });
    const done = await helped.cast('ana', 'burst', bo);
    expect(done).not.toHaveProperty('counteredBy');
    expect(helped.left('bo')).toBe(36);
    expect(helped.slots('bo')).toEqual([4, 3, 2]);
  });

  it('needs something to be seen or heard, and may be a mere word', async () => {
    const { cast, asked, left } = await scene([
      mage('ana', ['thought', 'burst']),
      mage('bo', ['heckle']),
    ]);
    await cast('ana', 'thought', bo);
    expect(asked).toEqual([]);
    expect(left('bo')).toBe(36);
  });

  it('goes on when what reacts does not counter', async () => {
    const { cast, asked, left } = await scene([
      mage('ana', ['burst']),
      mage('bo', ['heckle']),
    ]);
    await cast('ana', 'burst', bo);
    expect(asked).toEqual(['bo reaction heckle']);
    expect(left('bo')).toBe(36);
  });

  it('changes nothing if the game refuses it', async () => {
    const { magic, cast, left } = await scene([
      mage('ana', ['burst']),
      mage('bo', ['heckle']),
    ]);
    magic.pipeline.use({
      source: 'game',
      order: step,
      middleware: async (ctx) => {
        if (ctx.value.pending.casting?.spell === 'heckle') {
          ctx.refuse({ code: 'combat.prevented', detail: { by: 'game' } });
        }
        await ctx.next();
      },
    });
    await cast('ana', 'burst', bo);
    expect(left('bo')).toBe(36);
  });
});

describe('a spell that ends the others', () => {
  it('ends those of its level or less, and may fail on the rest', async () => {
    const { cast, play, magic, names, state } = await scene(
      [
        mage('ana', ['unravel']),
        mage('bo', ['ward', 'curse'], {
          resources: spellSlots([{ progression: 'full', level: 11 }]),
        }),
      ],
      [11, 12],
    );
    await play(async (ctx) => {
      magic.combat.apply(ctx, 'bo', { id: 'blessing', source: 'temple' });
      const cost = { ...ctx.value.turn, current: 'bo' };
      ctx.update((draft) => Object.assign(draft.turn, cost));
      await magic.cast(ctx, 'bo', 'ward', { targets: ['bo'] });
      magic.combat.apply(ctx, 'bo', { id: 'curse', source: 'bo', level: 5 });
      ctx.update((draft) => {
        draft.turn.current = 'ana';
      });
    });
    const { outcomes } = await cast('ana', 'unravel', bo);
    // 11 + 3 against 15.
    expect(outcomes).toMatchObject([
      {
        id: 'bo',
        affected: true,
        dispelled: [
          { spell: 'ward', source: 'bo', level: 1, test: null, ended: true },
          {
            spell: 'curse',
            level: 5,
            test: { kind: 'check', ability: 'intelligence', difficulty: 15 },
            ended: false,
          },
        ],
      },
    ]);
    expect(names('bo')).toEqual(['blessing', 'slot-used', 'curse']);
    expect(concentrationOf(state().combatants['bo'])).toBeUndefined();
  });

  it('ends a higher one with the check', async () => {
    const { cast, play, magic, names } = await scene(
      [mage('ana', ['unravel']), mage('bo', [])],
      [12],
    );
    await play(async (ctx) => {
      magic.combat.apply(ctx, 'bo', { id: 'curse', level: 5 });
    });
    const { outcomes } = await cast('ana', 'unravel', bo);
    expect(outcomes[0].affected).toBe(true);
    expect(names('bo')).toEqual([]);
  });

  it('passes over what ended with another one', async () => {
    const { cast, play, magic } = await scene([
      mage('ana', ['unravel']),
      mage('bo', ['ward']),
    ]);
    await play(async (ctx) => {
      const { combat } = magic;
      combat.apply(ctx, 'bo', { id: 'concentration', source: 'bo', level: 1 });
      combat.apply(ctx, 'bo', { id: 'held', heldBy: 'bo', level: 1 });
    });
    const { outcomes } = await cast('ana', 'unravel', bo);
    expect(outcomes[0].dispelled).toHaveLength(1);
  });

  it('needs a map to aim at an area', async () => {
    const { play, magic } = await scene([mage('ana', ['unravel', 'burst'])]);
    await play(async (ctx) => {
      const run = await magic.cast(ctx, 'ana', 'unravel', { aimedAt: 'fog' });
      expect(run).toMatchObject({ reason: { code: 'combat.no-effect' } });
    });
    await expect(
      play((ctx) => magic.cast(ctx, 'ana', 'burst', { aimedAt: 'fog' })),
    ).rejects.toMatchObject({
      cause: { message: '"burst" ends no spell' },
    });
  });
});

describe('a long casting in a fight', () => {
  it('takes the action of ten turns, then a slot', async () => {
    const { cast, turn, slots, left, state } = await scene([
      mage('ana', ['study']),
      mage('bo', []),
    ]);
    for (let index = 9; index > 0; index -= 1) {
      const casting = await cast('ana', 'study');
      expect(casting).toMatchObject({ left: index, outcomes: [] });
      expect(concentrationOf(state().combatants['ana'])).toBeDefined();
      expect(slots('ana')).toEqual([4, 3, 2]);
      await turn(2);
    }
    const last = await cast('ana', 'study', bo);
    expect(last).not.toHaveProperty('left');
    expect(left('bo')).toBe(35);
    expect(slots('ana')).toEqual([3, 3, 2]);
    expect(concentrationOf(state().combatants['ana'])).toBeUndefined();
  });

  it('remembers how it was started, as a ritual', async () => {
    const { cast, play, magic, state, slots } = await scene([
      mage('ana', ['sense']),
    ]);
    expect((await cast('ana', 'sense', { ritual: true })).left).toBe(99);
    await play(async (ctx) => {
      expect(magic.plan(ctx, 'ana', 'sense')).toMatchObject({
        way: 'ritual',
        left: 98,
      });
      // The fight is over: the time goes by at once.
      const run = await magic.combat.outside(
        [state().combatants['ana']],
        async (outside) => magic.cast(outside, 'ana', 'sense'),
      );
      expect(run).toMatchObject({
        value: { value: { value: { way: 'ritual' } } },
      });
    });
    expect(slots('ana')).toEqual([4, 3, 2]);
  });

  it('keeps its slot or its free use for the end', async () => {
    const { cast, turn, state } = await scene([
      mage('ana', ['study'], {
        casting: { free: { study: 'gift' } },
        resources: {
          ...spellSlots([{ progression: 'full', level: 5 }]),
          gift: createResource({ max: 1 }),
        },
      }),
    ]);
    const at2 = await cast('ana', 'study', { slot: 'spell-slot:2' });
    expect(at2.level).toBe(2);
    await turn();
    expect((await cast('ana', 'study')).level).toBe(2);
    await turn(3);
    await cast('ana', 'study', { free: true, materials: true });
    await turn();
    expect((await cast('ana', 'study')).way).toBe('free');
    expect(resourceLeft(state().combatants['ana'].resources, 'gift')).toBe(1);
  });

  it('is lost with a turn without it, or with the concentration', async () => {
    const { cast, turn, play, magic, names } = await scene([
      mage('ana', ['study']),
    ]);
    await cast('ana', 'study');
    await turn(2);
    expect(names('ana')).toEqual([]);
    expect((await cast('ana', 'study')).left).toBe(9);
    await play(async (ctx) => endConcentration(magic.combat, ctx, 'ana'));
    await turn();
    expect((await cast('ana', 'study')).left).toBe(9);
  });
});

describe('a readied spell', () => {
  const ready = (
    { magic, play }: Awaited<ReturnType<typeof scene>>,
    spell: string,
  ) =>
    play((ctx) =>
      magic.ready(ctx, 'ana', spell, { trigger: 'the door opens' }),
    );

  it('is cast now, and released later with a reaction', async () => {
    const all = await scene([mage('ana', ['burst', 'ward']), mage('bo', [])]);
    const { magic, play, state, slots, left, turn, asked } = all;
    expect(await ready(all, 'burst')).toMatchObject({
      value: { readied: 'the door opens', outcomes: [] },
    });
    expect(slots('ana')).toEqual([3, 3, 2]);
    const ana = () => state().combatants['ana'];
    expect(ana().budget).toMatchObject({ action: false, followUp: null });
    expect(readiedOf(ana())).toMatchObject({ spell: 'burst', level: 1 });
    await turn();
    const run = await play((ctx) => magic.release(ctx, 'ana', bo));
    expect(run).toMatchObject({ value: { outcomes: [{ affected: true }] } });
    expect(left('bo')).toBe(36);
    expect(asked).toEqual(['ana reaction burst']);
    expect(ana().budget.reaction).toBe(false);
    expect(ana().effects).toEqual([]);
    expect(await play((ctx) => magic.release(ctx, 'ana', bo))).toMatchObject({
      value: null,
    });
  });

  it('then holds its own concentration', async () => {
    const all = await scene([mage('ana', ['ward']), mage('bo', [])]);
    await ready(all, 'ward');
    await all.play((ctx) => all.magic.release(ctx, 'ana', bo));
    expect(all.names('bo')).toEqual(['ward']);
    expect(all.names('ana')).toEqual(['slot-used', 'concentration']);
  });

  it('is lost at the next turn, or kept if it declines', async () => {
    const all = await scene(
      [mage('ana', ['burst']), mage('bo', [])],
      [],
      declineAll,
    );
    await ready(all, 'burst');
    await all.turn();
    const kept = await all.play((ctx) => all.magic.release(ctx, 'ana', bo));
    expect(kept).toMatchObject({ value: null });
    expect(all.names('ana')).toEqual(['concentration']);
    // Until its turn starts.
    await all.turn(2);
    expect(all.names('ana')).toEqual([]);
  });

  it('can be countered as it is cast, and its target out of range', async () => {
    const all = await scene(
      [mage('ana', ['burst']), mage('bo', ['counter'])],
      [5],
    );
    expect(await ready(all, 'burst')).toMatchObject({
      value: { counteredBy: 'bo' },
    });
    expect(all.names('ana')).toEqual([]);

    const far = await scene([mage('ana', ['burst']), mage('bo', [])]);
    await ready(far, 'burst');
    await far.play(async (ctx) => {
      const before = ctx.value;
      const run = await far.magic.release(ctx, 'ana', {
        targets: [{ id: 'bo', distance: 90 }],
      });
      expect(run).toMatchObject({ reason: { code: 'combat.out-of-range' } });
      expect(ctx.value).toEqual(before);
    });
    expect(far.asked).toEqual([]);
  });

  it('is a spell cast with an action', async () => {
    const all = await scene([mage('ana', ['word'])]);
    expect(await ready(all, 'word')).toMatchObject({
      reason: { code: 'combat.not-readied' },
    });
  });
});

it('a trigger is for a reaction', () => {
  expect(
    () =>
      new Magic(new Combat(() => 1), {
        odd: { ...SPELLS['burst'], id: 'odd', trigger: { on: 'hit' } },
      }),
  ).toThrow('is no reaction');
});
