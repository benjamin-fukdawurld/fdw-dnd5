import {
  HEROIC_INSPIRATION,
  ask,
  resourceLeft,
  spendResource,
  type Decide,
  type RerollQuestion,
} from '@fdw-dnd5/effects';
import type { IMiddlewareContext } from '@fdw-kit/pipeline';
import type {
  CombatRefusal,
  Combatant,
  Cost,
  Spendable,
  Spending,
  Status,
} from './types.js';

type Context<V extends Spendable> = IMiddlewareContext<V, CombatRefusal>;

function record<V extends Spendable>(ctx: Context<V>, spending: Spending) {
  ctx.update((draft) => {
    (draft as Spendable).spent.push(spending);
  });
}

function hasSpent({ spent }: Spendable, creature: string, cost: Cost) {
  return spent.some(
    (other) =>
      other.creature === creature && 'cost' in other && other.cost === cost,
  );
}

/** What is left of a resource, less what this roll has already used up. */
export function leftInRoll(
  { spent }: Spendable,
  { id, resources }: Status,
  resource: string,
): number {
  return spent.reduce(
    (left, other) =>
      other.creature === id &&
      'resource' in other &&
      other.resource === resource
        ? left - other.amount
        : left,
    resourceLeft(resources, resource),
  );
}

/** Uses up a resource in the pipeline of a roll; throws without enough. */
export function spendInRoll<V extends Spendable>(
  ctx: Context<V>,
  status: Status,
  resource: string,
  amount = 1,
): void {
  const left = leftInRoll(ctx.value, status, resource);
  if (!Number.isInteger(amount) || amount < 1 || left < amount) {
    throw new Error(`Not enough of "${resource}": ${left} of ${amount}`);
  }
  record(ctx, { creature: status.id, resource, amount });
}

/**
 * Offers a reaction in the pipeline of a roll, to a creature that can use one;
 * whether it did. `source` is what the reaction is.
 */
export async function reactInRoll<V extends Spendable>(
  ctx: Context<V>,
  status: Status,
  source: string,
  decide: Decide,
): Promise<boolean> {
  const { id, reaction } = status;
  if (!reaction || hasSpent(ctx.value, id, 'reaction')) return false;
  const question = { creature: id, source };
  if (!(await ask(decide, 'reaction', question, ctx.signal))) return false;
  record(ctx, { creature: id, cost: 'reaction' });
  return true;
}

/**
 * Offers to use Heroic Inspiration on one of the dice just thrown; its index,
 * or `null`. The new roll must be kept.
 */
export async function offerInspiration<V extends Spendable>(
  ctx: Context<V>,
  status: Status | null,
  dice: RerollQuestion['dice'],
  decide: Decide,
): Promise<number | null> {
  if (
    !status ||
    dice.length === 0 ||
    leftInRoll(ctx.value, status, HEROIC_INSPIRATION) < 1
  ) {
    return null;
  }
  const index = await ask(
    decide,
    'reroll',
    { creature: status.id, source: HEROIC_INSPIRATION, dice },
    ctx.signal,
  );
  if (index !== null) spendInRoll(ctx, status, HEROIC_INSPIRATION);
  return index;
}

/** What a combatant is once it has paid. */
export function pay(combatant: Combatant, spending: Spending): Combatant {
  if ('cost' in spending) {
    const { budget } = combatant;
    return { ...combatant, budget: { ...budget, [spending.cost]: false } };
  }
  if ('effect' in spending) {
    return {
      ...combatant,
      effects: combatant.effects.map((effect) =>
        effect.id === spending.effect
          ? { ...effect, data: { ...effect.data, used: true } }
          : effect,
      ),
    };
  }
  const { resource, amount } = spending;
  return {
    ...combatant,
    resources: spendResource(combatant.resources, resource, amount),
  };
}
