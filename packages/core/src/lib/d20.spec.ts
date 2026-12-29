import { after, before, replay } from '@fdw-kit/pipeline';
import { loadedRoller, rollDice } from '@fdw-tgk/dice';
import {
  D20_RULES,
  createD20Test,
  d20Order,
  d20Pipeline,
  resolveD20,
  rollMode,
  type D20Request,
  type D20Test,
} from '../index.js';

const request = (rest: Partial<D20Request> = {}): D20Test =>
  createD20Test({
    kind: 'check',
    creature: 'knight',
    ability: 'strength',
    difficulty: 15,
    ...rest,
  });

/** Runs a test without any effect, with these d20s. */
async function run(rolls: number[], rest?: Partial<D20Request>) {
  const { value } = await d20Pipeline(loadedRoller(rolls)).run(request(rest));
  return value;
}

describe('a d20 test', () => {
  it('adds the bonuses to the d20, and succeeds on the difficulty', async () => {
    const bonuses = [
      { label: 'strength', value: 3 },
      { label: 'exhausted', value: -1 },
    ];
    expect((await run([13], { bonuses })).result).toEqual({
      success: true,
      critical: false,
      natural: 13,
      total: 15,
    });
    expect((await run([12], { bonuses })).result?.success).toBe(false);
  });

  it('has neither success nor failure without a difficulty', async () => {
    const { result } = await run([20], { difficulty: null });
    expect(result).toMatchObject({ success: null, total: 20 });
  });

  it('starts from a request, whatever else it holds', () => {
    const played = { ...request(), rolls: [3] };
    expect(createD20Test(played).rolls).toEqual([]);
  });

  it('leaves a journal that gives the same value again', async () => {
    const test = request();
    const { value, journal } = await d20Pipeline(loadedRoller([9])).run(test);
    expect(journal.map(({ label }) => label)).toEqual([
      'Roll the d20',
      'Resolve the test',
    ]);
    expect(replay(test, journal)).toEqual(value);
  });
});

describe('advantage and disadvantage', () => {
  it.each([
    [[], [], 'normal'],
    [['a'], [], 'advantage'],
    [['a', 'b'], [], 'advantage'],
    [[], ['a'], 'disadvantage'],
    [['a', 'b'], ['c'], 'normal'],
  ])('%j against %j: %s', (advantage, disadvantage, mode) => {
    expect(rollMode({ advantage, disadvantage })).toBe(mode);
  });

  it('throws two d20s and keeps one', async () => {
    const high = await run([4, 17], { advantage: ['help'] });
    expect(high.rolls).toEqual([4, 17]);
    expect(high.result?.natural).toBe(17);

    const low = await run([4, 17], { disadvantage: ['poisoned'] });
    expect(low.result?.natural).toBe(4);
  });

  it('throws a single d20 when they cancel out', async () => {
    const both = { advantage: ['help'], disadvantage: ['poisoned'] };
    expect((await run([4], both)).rolls).toEqual([4]);
  });
});

describe('the natural 1 and 20', () => {
  const plus30 = [{ label: 'huge', value: 30 }];

  it('decide an attack', async () => {
    expect(
      (await run([1], { kind: 'attack', bonuses: plus30 })).result?.success,
    ).toBe(false);
    expect(
      (await run([20], { kind: 'attack', difficulty: 99 })).result,
    ).toMatchObject({ success: true, critical: true });
  });

  it.each(['check', 'save'] as const)('do not decide a %s', async (kind) => {
    expect((await run([1], { kind, bonuses: plus30 })).result?.success).toBe(
      true,
    );
    expect((await run([20], { kind, difficulty: 21 })).result).toMatchObject({
      success: false,
      critical: false,
    });
  });

  it('a wider critical range still has to hit', async () => {
    const champion = { kind: 'attack', criticalFrom: 19 } as const;
    expect((await run([19], champion)).result?.critical).toBe(true);
    expect(
      (await run([19], { ...champion, difficulty: 25 })).result,
    ).toMatchObject({ success: false, critical: false });
    expect((await run([18], champion)).result?.critical).toBe(false);
  });
});

describe('an automatic result', () => {
  it.each([
    ['success', true],
    ['failure', false],
  ] as const)('%s: throws nothing', async (automatic, success) => {
    const { rolls, result } = await run([], { kind: 'attack', automatic });
    expect(rolls).toEqual([]);
    expect(result).toEqual({
      success,
      critical: false,
      natural: null,
      total: null,
    });
  });

  it('may come after the roll, which is kept', async () => {
    const pipeline = d20Pipeline(loadedRoller([2]));
    pipeline.use({
      source: 'legendary resistance',
      order: before(d20Order.resolve),
      middleware: async (ctx) => {
        if (!resolveD20(ctx.value).success) {
          ctx.update((test) => {
            test.automatic = 'success';
          });
        }
        await ctx.next();
      },
    });
    const { value } = await pipeline.run(request({ kind: 'save' }));
    expect(value.result).toMatchObject({ success: true, natural: 2 });
  });
});

describe('the effects of the game', () => {
  it('add a die before the roll', async () => {
    const roller = loadedRoller([3, 12]);
    const pipeline = d20Pipeline(roller);
    pipeline.use({
      source: 'bless',
      order: before(d20Order.roll),
      middleware: async (ctx) => {
        const { total } = rollDice('1d4', roller);
        ctx.update((test) => {
          test.bonuses.push({ label: 'bless', value: total });
        });
        await ctx.next();
      },
    });
    const { value } = await pipeline.run(request());
    expect(value.result).toMatchObject({ success: true, total: 15 });
  });

  it('change the difficulty after the roll', async () => {
    const pipeline = d20Pipeline(loadedRoller([16]));
    pipeline.use({
      source: 'shield',
      order: after(d20Order.roll),
      middleware: async (ctx) => {
        ctx.update((test) => {
          test.difficulty = 20;
        });
        await ctx.next();
      },
    });
    const { value } = await pipeline.run(request({ kind: 'attack' }));
    expect(value.result?.success).toBe(false);
  });

  it('read the result once it is set', async () => {
    const seen: unknown[] = [];
    const pipeline = d20Pipeline(loadedRoller([18]));
    pipeline.use({
      source: 'counterattack',
      order: after(d20Order.resolve),
      middleware: async (ctx) => {
        seen.push(ctx.value.result?.success);
        await ctx.next();
      },
    });
    await pipeline.run(request());
    expect(seen).toEqual([true]);
  });

  it('read the fields the game adds, and refuse the test', async () => {
    interface Shot extends D20Test {
      arrows: number;
    }
    type Refused = { code: 'shot.no-arrow' };
    const pipeline = d20Pipeline<Shot, Refused>(loadedRoller([]));
    pipeline.use({
      source: 'rules',
      order: before(d20Order.roll),
      middleware: async (ctx) => {
        if (ctx.value.arrows === 0) ctx.refuse({ code: 'shot.no-arrow' });
        await ctx.next();
      },
    });
    const result = await pipeline.run({ ...request(), arrows: 0 });
    expect(result).toMatchObject({
      status: 'failure',
      reason: { code: 'shot.no-arrow' },
    });
  });

  it('are told apart from the rules by their source', () => {
    const pipeline = d20Pipeline(loadedRoller([]));
    expect(pipeline.removeBySource(D20_RULES)).toBe(2);
  });
});

describe('a broken test', () => {
  it('cannot be resolved without a roll', () => {
    expect(() => resolveD20(request())).toThrow('no roll to resolve');
  });

  it.each([1.5, NaN])('refuses a bonus or a difficulty of %s', async (n) => {
    await expect(
      run([10], { bonuses: [{ label: 'odd', value: n }] }),
    ).rejects.toMatchObject({
      cause: { message: `Invalid bonus "odd": ${n}` },
    });
    await expect(run([10], { difficulty: n })).rejects.toMatchObject({
      cause: { message: `Invalid difficulty: ${n}` },
    });
  });
});
