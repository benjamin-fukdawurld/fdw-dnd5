import { Pipeline, defineOrders } from '@fdw-kit/pipeline';
import {
  addEffect,
  applyingEffects,
  conditionsOf,
  isQuelled,
  createEffect,
  effectMiddleware,
  effectSource,
  effectsInTime,
  effectsInTurns,
  elapseEffects,
  endEffectsOn,
  expireEffects,
  hasCondition,
  inSeconds,
  isIncapacitated,
  isMagical,
  lasting,
  modifiersOf,
  removeEffect,
  activeEffects,
  sumModifiers,
  toTime,
  toTurns,
  type ActiveEffect,
  type EffectInput,
} from '../index.js';

const names = (effects: readonly ActiveEffect[]) =>
  effects.map(({ id, source }) => `${id}/${source}`);
const from = (id: string, source: string, more: Partial<EffectInput> = {}) =>
  createEffect({ id, source, ...more });
const point = { id: 'orc', round: 2, phase: 'end' } as const;

describe('an effect', () => {
  it('has a default for all but its name', () => {
    expect(createEffect({ id: 'bless' })).toEqual({
      id: 'bless',
      source: null,
      until: null,
      endsOn: [],
      save: null,
      potency: 0,
      conditions: [],
      modifiers: {},
      data: {},
    });
  });

  it.each<[string, Partial<EffectInput>]>([
    ['end', { until: { seconds: 0 } }],
    ['end', { until: { ...point, round: 1.5 } }],
    [
      'difficulty',
      { save: { ability: 'wisdom', difficulty: NaN, phase: 'end' } },
    ],
    ['potency', { potency: Infinity }],
    ['level', { level: -1 }],
    ['level', { level: 1.5 }],
    ['condition', { conditions: ['sleepy' as 'prone'] }],
    ['speed', { modifiers: { speed: 2.5 } }],
  ])('refuses: %s', (what, input) => {
    expect(() => createEffect({ id: 'x', ...input })).toThrow(
      `Invalid ${what} of "x"`,
    );
  });

  it('says who concentrates on it, if anyone does', () => {
    expect(createEffect({ id: 'web', heldBy: 'ana' }).heldBy).toBe('ana');
    expect(createEffect({ id: 'web' })).not.toHaveProperty('heldBy');
  });

  it('says what it leaves when it ends, if anything', () => {
    const leaves = { id: 'tired', conditions: ['incapacitated' as const] };
    expect(createEffect({ id: 'haste', leaves }).leaves).toEqual(leaves);
    expect(createEffect({ id: 'haste' })).not.toHaveProperty('leaves');
  });

  it('replaces the same one from the same source only', () => {
    let effects = [from('hex', 'ana'), from('hex', 'bo')];
    effects = addEffect(effects, from('hex', 'ana', { potency: 2 }));
    expect(names(effects)).toEqual(['hex/bo', 'hex/ana']);
    expect(effects[1].potency).toBe(2);
  });

  it('is removed whole, or for one source', () => {
    const effects = [from('hex', 'ana'), from('hex', 'bo')];
    expect(names(removeEffect(effects, 'hex', 'ana'))).toEqual(['hex/bo']);
    expect(removeEffect(effects, 'hex')).toEqual([]);
    expect(removeEffect(effects, 'bless')).toBe(effects);
  });
});

describe('two effects of one name', () => {
  const weak = from('aid', 'ana', { modifiers: { speed: 5 } });
  const strong = from('aid', 'bo', { potency: 1, modifiers: { speed: 10 } });

  it('do not add up: the strongest counts', () => {
    for (const effects of [
      [weak, strong],
      [strong, weak],
    ]) {
      expect(applyingEffects(effects)).toEqual([strong]);
      expect(sumModifiers(effects, 'speed')).toBe(10);
    }
    expect(sumModifiers([weak, strong], 'armorClass')).toBe(0);
  });

  it('count for the latest when they are equal', () => {
    const effects = [from('aid', 'ana'), from('aid', 'bo')];
    expect(names(applyingEffects(effects))).toEqual(['aid/bo']);
  });

  it('count once for each source when the definition says so', () => {
    const applying = applyingEffects([weak, strong], { bySource: true });
    expect(applying).toEqual([weak, strong]);
  });

  it('leave those of other names alone', () => {
    const effects = [strong, from('haste', 'ana', { modifiers: { speed: 5 } })];
    expect(sumModifiers(effects, 'speed')).toBe(15);
  });
});

describe('what an effect changes', () => {
  it('is read from the effects that count, the latest last', () => {
    const effects = [
      from('enlarge', 'a', { modifiers: { size: 'large', speed: 10 } }),
      from('enlarge', 'b', { modifiers: { size: 'huge' } }),
      from('wings', 'a', {
        modifiers: { speeds: { fly: 'walk' }, senses: { darkvision: 60 } },
      }),
      from('pierce', 'a', { modifiers: { pierces: ['fire', 'cold'] } }),
      from('shrink', 'a', { modifiers: { size: 'tiny' } }),
    ];
    expect(modifiersOf(effects, 'size')).toEqual(['huge', 'tiny']);
    expect(modifiersOf(effects, 'speeds')).toEqual([{ fly: 'walk' }]);
    expect(modifiersOf(effects, 'pierces')).toEqual([['fire', 'cold']]);
    expect(modifiersOf(effects, 'nimble')).toEqual([]);
    expect(sumModifiers(effects, 'speed')).toBe(0);
  });

  it.each<[string, EffectInput['modifiers']]>([
    ['size', { size: 'enormous' as never }],
    ['fly', { speeds: { fly: 1.5 } }],
    ['swim', { speeds: { swim: -5 } }],
    ['darkvision', { senses: { darkvision: NaN } }],
    ['armored', { armored: 0.5 }],
  ])('has a possible %s', (name, modifiers) => {
    expect(() => createEffect({ id: 'x', modifiers })).toThrow(
      `Invalid ${name} of "x"`,
    );
  });
});

describe('the conditions', () => {
  const held = from('hold-person', 'ana', { conditions: ['paralyzed'] });

  it('come from the effects', () => {
    const effects = [held, from('prone', 'bo', { conditions: ['prone'] })];
    expect(conditionsOf({ effects })).toEqual([
      { condition: 'paralyzed', source: 'ana', until: null },
      { condition: 'prone', source: 'bo', until: null },
    ]);
    expect(hasCondition({ effects }, 'blinded', 'prone')).toBe(true);
    expect(hasCondition({ effects }, 'blinded')).toBe(false);
  });

  it.each(['wards', 'voids'] as const)('do nothing: %s', (modifier) => {
    const free = from('freedom', 'bo', {
      modifiers: { [modifier]: ['paralyzed'] },
    });
    expect(conditionsOf({ effects: [held, free] })).toEqual([]);
    expect(isIncapacitated({ effects: [held, free] })).toBe(false);
  });

  it('incapacitate, or not', () => {
    expect(isIncapacitated({ effects: [held] })).toBe(true);
    const prone = from('prone', 'bo', { conditions: ['prone'] });
    expect(isIncapacitated({ effects: [prone] })).toBe(false);
  });
});

it('keeps the level of the spell that it comes from', () => {
  expect(createEffect({ id: 'light', level: 0 }).level).toBe(0);
  expect(createEffect({ id: 'rage' })).not.toHaveProperty('level');
});

describe('a duration', () => {
  it('is counted in seconds', () => {
    expect(inSeconds({ amount: 1, unit: 'round' })).toBe(6);
    expect(inSeconds({ amount: 10, unit: 'minute' })).toBe(600);
    expect(lasting({ amount: 8, unit: 'hour' })).toEqual({ seconds: 28_800 });
    expect(inSeconds({ amount: 2, unit: 'day' })).toBe(172_800);
    expect(() => inSeconds({ amount: 0, unit: 'day' })).toThrow(
      'Invalid duration: 0 day',
    );
  });

  it('becomes rounds, rounded up', () => {
    const now = { id: 'ana', round: 3 };
    expect(toTurns({ seconds: 60 }, now)).toEqual({
      id: 'ana',
      round: 13,
      phase: 'start',
    });
    expect(toTurns({ seconds: 7 }, now)).toMatchObject({ round: 5 });
    expect(toTurns(point, now)).toBe(point);
  });

  it('becomes seconds again, unless it is about to end', () => {
    expect(toTime({ id: 'ana', round: 13, phase: 'start' }, 5)).toEqual({
      seconds: 48,
    });
    expect(toTime(point, 2)).toBeNull();
    expect(toTime({ seconds: 5 }, 2)).toEqual({ seconds: 5 });
  });

  it('goes from one count to the other for a whole list', () => {
    const effects = [
      from('bless', 'ana', { until: { seconds: 60 } }),
      from('curse', 'bo'),
    ];
    const inTurns = effectsInTurns(effects, { id: 'ana', round: 1 });
    expect(inTurns[0].until).toEqual({ id: 'ana', round: 11, phase: 'start' });
    expect(effectsInTime(inTurns, 1)).toEqual(effects);
    expect(names(effectsInTime(inTurns, 11))).toEqual(['curse/bo']);
  });
});

describe('the end of an effect', () => {
  it.each([
    ['another turn', 'mira', 2, 'end', false],
    ['the start of the turn', 'orc', 2, 'start', false],
    ['the round before', 'orc', 1, 'end', false],
    ['its time', 'orc', 2, 'end', true],
    ['the round after, if the orc is gone', 'mira', 3, 'start', true],
  ] as const)('in a fight: %s', (_, id, round, phase, over) => {
    const effects = [from('curse', 'bo'), from('x', 'ana', { until: point })];
    const left = expireEffects(effects, { id, round, phase });
    expect(left).toHaveLength(over ? 1 : 2);
    if (!over) expect(left).toBe(effects);
  });

  it('comes with time, outside of a fight', () => {
    const effects = [
      from('curse', 'bo'),
      from('bless', 'ana', { until: { seconds: 60 } }),
    ];
    expect(elapseEffects(effects, 59)[1].until).toEqual({ seconds: 1 });
    expect(names(elapseEffects(effects, 60))).toEqual(['curse/bo']);
    expect(() => elapseEffects(effects, -1)).toThrow('Invalid time: -1');
  });

  it('crashes when the two counts are mixed', () => {
    const seconds = [from('bless', 'ana', { until: { seconds: 60 } })];
    expect(() => expireEffects(seconds, point)).toThrow('ends in seconds');
    const turns = [from('bless', 'ana', { until: point })];
    expect(() => elapseEffects(turns, 6)).toThrow('ends in turns');
  });

  it('comes early with an event, a long rest being a short one too', () => {
    const effects = [
      from('invisibility', 'ana', { endsOn: ['attacks'] }),
      from('song', 'ana', { endsOn: ['short-rest'] }),
      from('aid', 'ana', { endsOn: ['long-rest'] }),
    ];
    expect(names(endEffectsOn(effects, 'attacks'))).toEqual([
      'song/ana',
      'aid/ana',
    ]);
    expect(endEffectsOn(effects, 'short-rest')).toHaveLength(2);
    expect(endEffectsOn(effects, 'long-rest')).toHaveLength(1);
    expect(endEffectsOn(effects, 'dawn')).toBe(effects);
  });
});

describe('effectMiddleware', () => {
  interface Value {
    effects: ActiveEffect[];
    seen: string[];
  }
  const { step } = defineOrders(['step']);

  function run(effects: ActiveEffect[], bySource: boolean) {
    const pipeline = new Pipeline<Value>();
    pipeline.use(
      effectMiddleware<Value>(
        { id: 'mark', bySource },
        {
          order: step,
          read: (value) => value.effects,
          apply: (ctx, { source }) =>
            ctx.update((draft) => {
              draft.seen.push(String(source));
            }),
        },
      ),
    );
    return { pipeline, result: pipeline.run({ effects, seen: [] }) };
  }
  const marks = [from('mark', 'ana'), from('mark', 'bo'), from('aid', 'cy')];

  it('applies what counts, and leaves the value alone without it', async () => {
    const { pipeline, result } = run(marks, false);
    expect((await result).value.seen).toEqual(['bo']);
    expect((await run(marks, true).result).value.seen).toEqual(['ana', 'bo']);
    expect((await run([marks[2]], true).result).value.seen).toEqual([]);
    expect(pipeline.removeBySource(effectSource('mark'))).toBe(1);
  });
});

describe('a suppressed effect', () => {
  const rot = from('rot', 'water', {
    conditions: ['blinded'],
    modifiers: { speed: -5 },
  });
  const balm = from('balm', 'herbs', { modifiers: { suppresses: ['rot'] } });

  it('stays, but does nothing', () => {
    const effects = [rot, balm];
    expect(names(activeEffects(effects))).toEqual(['balm/herbs']);
    expect(names(applyingEffects(effects))).toEqual(['balm/herbs']);
    expect(conditionsOf({ effects })).toEqual([]);
    expect(hasCondition({ effects }, 'blinded')).toBe(false);
    expect(sumModifiers(effects, 'speed')).toBe(0);
  });

  it('comes back once what suppresses it is over', () => {
    const effects = removeEffect([rot, balm], 'balm');
    expect(activeEffects(effects)).toBe(effects);
    expect(hasCondition({ effects }, 'blinded')).toBe(true);
    expect(sumModifiers(effects, 'speed')).toBe(-5);
  });

  it('does not act in a pipeline either', async () => {
    const pipeline = new Pipeline<{ effects: ActiveEffect[]; seen: number }>();
    pipeline.use(
      effectMiddleware<{ effects: ActiveEffect[]; seen: number }>(
        { id: 'rot' },
        {
          order: defineOrders(['step']).step,
          read: ({ effects }) => effects,
          apply: (ctx) => {
            ctx.update((draft) => {
              draft.seen += 1;
            });
          },
        },
      ),
    );
    const seen = async (effects: ActiveEffect[]) => {
      const run = await pipeline.run({ effects, seen: 0 });
      return run.value.seen;
    };
    expect(await seen([rot])).toBe(1);
    expect(await seen([rot, balm])).toBe(0);
  });
});

describe('who is unhindered', () => {
  const free = createEffect({ id: 'free', modifiers: { unhindered: true } });
  const held = (more: Partial<EffectInput>) =>
    createEffect({
      id: 'web',
      conditions: ['restrained', 'blinded'],
      ...more,
    });

  it.each<[string, Partial<EffectInput>, boolean]>([
    ['a spell', { level: 2 }, true],
    ['a concentration', { heldBy: 'ana' }, true],
    ['a net', {}, false],
  ])('is not held by %s', (_, more, spared) => {
    const effect = held(more);
    expect(isMagical(effect)).toBe(spared);
    const conditions = (effects: ActiveEffect[]) =>
      conditionsOf({ effects }).map(({ condition }) => condition);
    expect(conditions([effect])).toEqual(['restrained', 'blinded']);
    expect(conditions([effect, free])).toEqual(
      spared ? ['blinded'] : ['restrained', 'blinded'],
    );
  });
});

describe('who is where no magic works', () => {
  it('keeps only what is no magic', () => {
    const field = createEffect({ id: 'field', modifiers: { quells: true } });
    const spell = createEffect({ id: 'web', level: 2 });
    const net = createEffect({ id: 'net' });
    expect(names(activeEffects([spell, net]))).toHaveLength(2);
    expect(names(activeEffects([spell, net, field]))).toEqual(
      names([net, field]),
    );
    expect([isQuelled([spell]), isQuelled([field])]).toEqual([false, true]);
    // The field itself comes from a spell.
    const aura = createEffect({ ...field, level: 8 });
    expect(activeEffects([aura, spell])).toEqual([aura]);
  });
});
