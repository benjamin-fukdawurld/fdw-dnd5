import { Pipeline, defineOrders, type Refusal } from '@fdw-kit/pipeline';
import { rollDice, type Roller } from '@fdw-tgk/dice';
import type { D20Request, D20Result, D20Test } from './types.js';

/** The two steps of a d20 test, to place an effect before or after them. */
export const d20Order = defineOrders(['roll', 'resolve']);

/** The source of the middlewares of `d20Pipeline`. */
export const D20_RULES = '@fdw-dnd5/core';

/** A test ready to run. */
export function createD20Test(request: D20Request): D20Test {
  return {
    difficulty: null,
    advantage: [],
    disadvantage: [],
    bonuses: [],
    automatic: null,
    criticalFrom: 20,
    ...request,
    rolls: [],
    result: null,
  };
}

/** Advantage and disadvantage cancel out, however many there are of each. */
export function rollMode({
  advantage,
  disadvantage,
}: Pick<D20Test, 'advantage' | 'disadvantage'>):
  'normal' | 'advantage' | 'disadvantage' {
  if (advantage.length > 0 === disadvantage.length > 0) return 'normal';
  return advantage.length > 0 ? 'advantage' : 'disadvantage';
}

/** The d20 that counts, or `null` when none was thrown. */
function naturalRoll(test: Readonly<D20Test>): number | null {
  if (test.rolls.length === 0) return null;
  switch (rollMode(test)) {
    case 'advantage':
      return Math.max(...test.rolls);
    case 'disadvantage':
      return Math.min(...test.rolls);
    case 'normal':
      return test.rolls[0];
  }
}

function succeeds(
  { kind, automatic, difficulty }: Readonly<D20Test>,
  natural: number | null,
  total: number | null,
): boolean | null {
  if (automatic !== null) return automatic === 'success';
  if (natural === null || total === null) {
    throw new Error('The test has no roll to resolve');
  }
  if (kind === 'attack' && natural === 1) return false;
  if (kind === 'attack' && natural === 20) return true;
  return difficulty === null ? null : total >= difficulty;
}

/**
 * What a test gives as it stands. An effect can call it before the result is
 * set, to know whether it is worth being used.
 */
export function resolveD20(test: Readonly<D20Test>): D20Result {
  const { kind, bonuses, difficulty, criticalFrom } = test;
  for (const { label, value } of bonuses) {
    if (!Number.isInteger(value)) {
      throw new Error(`Invalid bonus "${label}": ${value}`);
    }
  }
  if (difficulty !== null && !Number.isInteger(difficulty)) {
    throw new Error(`Invalid difficulty: ${difficulty}`);
  }

  const natural = naturalRoll(test);
  const total =
    natural === null
      ? null
      : bonuses.reduce((sum, { value }) => sum + value, natural);
  const success = succeeds(test, natural, total);
  const critical =
    kind === 'attack' &&
    success === true &&
    natural !== null &&
    natural >= criticalFrom;
  return { success, critical, natural, total };
}

/**
 * The pipeline of a d20 test: throws the d20s, then resolves. The effects of
 * the game are middlewares placed around these two steps with `d20Order`.
 *
 * `C` may add fields to the test, for the effects to read; `R` lists the
 * refusals they may give.
 */
export function d20Pipeline<
  C extends D20Test = D20Test,
  R extends Refusal = never,
>(roller: Roller): Pipeline<C, R> {
  const pipeline = new Pipeline<C, R>();

  pipeline.use({
    label: 'Roll the d20',
    source: D20_RULES,
    order: d20Order.roll,
    middleware: async (ctx) => {
      if (ctx.value.automatic === null) {
        const count = rollMode(ctx.value) === 'normal' ? 1 : 2;
        const { rolls } = rollDice(`${count}d20`, roller);
        ctx.update((draft) => {
          (draft as D20Test).rolls = rolls;
        });
      }
      await ctx.next();
    },
  });

  pipeline.use({
    label: 'Resolve the test',
    source: D20_RULES,
    order: d20Order.resolve,
    middleware: async (ctx) => {
      const result = resolveD20(ctx.value);
      ctx.update((draft) => {
        (draft as D20Test).result = result;
      });
      await ctx.next();
    },
  });

  return pipeline;
}
