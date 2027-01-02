import type { Bonus } from '@fdw-dnd5/core';
import {
  declineAll,
  hasCondition,
  modifiersOf,
  type Decide,
} from '@fdw-dnd5/effects';
import type { DamageType } from '@fdw-dnd5/equipment';
import { Pipeline, defineOrders } from '@fdw-kit/pipeline';
import { parseDice, rollDice, type Dice, type Roller } from '@fdw-tgk/dice';
import { statusOf } from './combatant.js';
import { offerInspiration } from './offers.js';
import { COMBAT_RULES } from './tests.js';
import type {
  CombatRefusal,
  Combatant,
  Damage,
  DamageRequest,
  DamageResult,
  Healing,
  HealingRequest,
} from './types.js';

/** The two steps of damage, to place an effect before or after them. */
export const damageOrder = defineOrders(['roll', 'resolve']);

/** The two steps of healing. */
export const healingOrder = defineOrders(['roll', 'resolve']);

const read = (dice: Dice | string) =>
  typeof dice === 'string' ? parseDice(dice) : dice;

const sum = (values: readonly number[]) =>
  values.reduce((total, value) => total + value, 0);

/** What some dice are worth when the low ones count for `minimum`. */
const countDice = (rolls: readonly number[], minimum: number) =>
  sum(rolls.map((roll) => Math.max(roll, minimum)));

function sumBonuses(bonuses: readonly Bonus[]): number {
  for (const { label, value } of bonuses) {
    if (!Number.isInteger(value)) {
      throw new Error(`Invalid bonus "${label}": ${value}`);
    }
  }
  return sum(bonuses.map(({ value }) => value));
}

/** Damage ready to be rolled against a target; `dealer` is who attacks. */
export function createDamage(
  target: Combatant,
  {
    attacker = null,
    critical = false,
    fixed = false,
    strike = null,
    halved = [],
    spell,
    certain,
    parts,
  }: Omit<DamageRequest, 'target' | 'knockOut'>,
  dealer: Combatant | null = null,
): Damage {
  const { effects, defenses } = target;
  const vulnerabilities = [
    ...defenses.vulnerabilities,
    ...modifiersOf(effects, 'vulnerable').flat(),
  ];
  const resistances = [
    ...defenses.resistances,
    ...modifiersOf(effects, 'resists').flat(),
  ];
  return {
    target: target.creature.id,
    attacker,
    bearers: {
      target: statusOf(target),
      attacker: dealer && statusOf(dealer),
    },
    critical,
    fixed,
    strike,
    ...(spell && { spell }),
    ...(certain && { certain }),
    parts: parts.map(({ dice, type, bonuses = [], rolls = [] }) => ({
      dice: read(dice),
      type,
      bonuses,
      rolls,
    })),
    minimum: 0,
    halved,
    reductions: [],
    defenses: {
      // Two resistances to a type count once.
      resistances: target.underwater ? [...resistances, 'fire'] : resistances,
      vulnerabilities,
      immunities: [
        ...defenses.immunities,
        ...modifiersOf(effects, 'immune').flat(),
      ],
    },
    resistsAll:
      hasCondition(target, 'petrified') ||
      modifiersOf(effects, 'resistsAll').some(Boolean),
    pierced: dealer ? modifiersOf(dealer.effects, 'pierces').flat() : [],
    hitPoints: target.hitPoints,
    shaded: target.shaded,
    survives: false,
    spent: [],
    result: null,
  };
}

/**
 * What the damage gives as it stands. An effect can call it before the result
 * is set. The defenses apply to the whole of a type, after everything else:
 * resistance first, then vulnerability. The reductions come before them, on the
 * types in the order of the parts.
 */
export function resolveDamage({
  parts,
  minimum,
  halved,
  reductions,
  defenses,
  resistsAll,
  pierced,
  certain = false,
}: Readonly<Damage>): DamageResult {
  const rolled = new Map<DamageType, { shared: number; whole: number }>();
  for (const { dice, type, bonuses, rolls, whole } of parts) {
    if (rolls.length === 0 && dice.count > 0)
      throw new Error('The damage has not been rolled');
    const amount =
      countDice(rolls, minimum) + dice.modifier + sumBonuses(bonuses);
    const sums = rolled.get(type) ?? { shared: 0, whole: 0 };
    sums[whole ? 'whole' : 'shared'] += amount;
    rolled.set(type, sums);
  }

  let reduction = Math.max(0, sumBonuses(reductions));
  const types = [...rolled].map(([type, { shared, whole }]) => {
    const total = Math.max(0, shared) + whole;
    if (certain) return { type, rolled: total, taken: total };
    let taken =
      halved.reduce((left) => Math.floor(left / 2), Math.max(0, shared)) +
      whole;
    const spared = Math.min(reduction, taken);
    reduction -= spared;
    taken -= spared;
    if (
      (resistsAll || defenses.resistances.includes(type)) &&
      !pierced.includes(type)
    ) {
      taken = Math.floor(taken / 2);
    }
    if (defenses.vulnerabilities.includes(type)) taken *= 2;
    if (defenses.immunities.includes(type)) taken = 0;
    return { type, rolled: total, taken };
  });
  return { types, total: sum(types.map(({ taken }) => taken)) };
}

/**
 * The pipeline of damage: throws the dice, twice as many for a critical hit,
 * then resolves. It does not touch the hit points.
 */
export function damagePipeline(
  roller: Roller,
  decide: Decide = declineAll,
): Pipeline<Damage, CombatRefusal> {
  const pipeline = new Pipeline<Damage, CombatRefusal>();
  pipeline.use({
    label: 'Roll the damage',
    source: COMBAT_RULES,
    order: damageOrder.roll,
    middleware: async (ctx) => {
      const { critical, parts, minimum } = ctx.value;
      const thrown = parts.map(({ dice, rolls, attempts = 1 }) => {
        if (rolls.length > 0) return rolls;
        const count = dice.count * (critical ? 2 : 1);
        return Array.from(
          { length: attempts },
          () => rollDice({ ...dice, count }, roller).rolls,
        ).reduce((best, other) =>
          countDice(other, minimum) > countDice(best, minimum) ? other : best,
        );
      });
      ctx.update((draft) => {
        thrown.forEach((rolls, index) => {
          draft.parts[index].rolls = [...rolls];
        });
      });
      // Dice rolled for several targets are not those of this one.
      const own = parts.flatMap(({ dice: { faces }, rolls }, part) =>
        rolls.length > 0
          ? []
          : thrown[part].map((roll, index) => ({ faces, roll, part, index })),
      );
      const chosen = await offerInspiration(
        ctx,
        ctx.value.bearers.attacker,
        own.map(({ faces, roll }) => ({ faces, roll })),
        decide,
      );
      if (chosen !== null) {
        const { faces, part, index } = own[chosen];
        const { total } = rollDice(`1d${faces}`, roller);
        ctx.update((draft) => {
          draft.parts[part].rolls[index] = total;
        });
      }
      await ctx.next();
    },
  });
  pipeline.use({
    label: 'Resolve the damage',
    source: COMBAT_RULES,
    order: damageOrder.resolve,
    middleware: async (ctx) => {
      const result = resolveDamage(ctx.value);
      ctx.update((draft) => {
        draft.result = result;
      });
      await ctx.next();
    },
  });
  return pipeline;
}

/** Healing ready to be rolled for a target. */
export function createHealing(
  target: Combatant,
  { dice, bonuses = [] }: Omit<HealingRequest, 'target'>,
): Healing {
  return {
    target: target.creature.id,
    bearer: statusOf(target),
    dice: dice === undefined ? null : read(dice),
    bonuses,
    rolls: [],
    spent: [],
    total: null,
  };
}

/** The pipeline of healing: throws the dice, if any, then adds up. */
export function healingPipeline(
  roller: Roller,
): Pipeline<Healing, CombatRefusal> {
  const pipeline = new Pipeline<Healing, CombatRefusal>();
  pipeline.use({
    label: 'Roll the healing',
    source: COMBAT_RULES,
    order: healingOrder.roll,
    middleware: async (ctx) => {
      const { dice } = ctx.value;
      if (dice) {
        const { rolls } = rollDice(dice, roller);
        ctx.update((draft) => {
          draft.rolls = rolls;
        });
      }
      await ctx.next();
    },
  });
  pipeline.use({
    label: 'Resolve the healing',
    source: COMBAT_RULES,
    order: healingOrder.resolve,
    middleware: async (ctx) => {
      const { dice, rolls, bonuses } = ctx.value;
      const total = sum(rolls) + (dice?.modifier ?? 0) + sumBonuses(bonuses);
      ctx.update((draft) => {
        draft.total = Math.max(0, total);
      });
      await ctx.next();
    },
  });
  return pipeline;
}
