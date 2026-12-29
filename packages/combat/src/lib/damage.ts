import type { Bonus } from '@fdw-dnd5/core';
import type { DamageType } from '@fdw-dnd5/equipment';
import { Pipeline, defineOrders } from '@fdw-kit/pipeline';
import { parseDice, rollDice, type Dice, type Roller } from '@fdw-tgk/dice';
import { hasCondition } from './conditions.js';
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

function sumBonuses(bonuses: readonly Bonus[]): number {
  for (const { label, value } of bonuses) {
    if (!Number.isInteger(value)) {
      throw new Error(`Invalid bonus "${label}": ${value}`);
    }
  }
  return sum(bonuses.map(({ value }) => value));
}

/** Damage ready to be rolled against a target. */
export function createDamage(
  target: Combatant,
  {
    attacker = null,
    critical = false,
    halved = [],
    parts,
  }: Omit<DamageRequest, 'target'>,
): Damage {
  const { resistances, vulnerabilities, immunities } = target.defenses;
  return {
    target: target.creature.id,
    attacker,
    critical,
    parts: parts.map(({ dice, type, bonuses = [], rolls = [] }) => ({
      dice: read(dice),
      type,
      bonuses,
      rolls,
    })),
    halved,
    defenses: { resistances, vulnerabilities, immunities },
    resistsAll: hasCondition(target, 'petrified'),
    result: null,
  };
}

/**
 * What the damage gives as it stands. An effect can call it before the result
 * is set. The defenses apply to the whole of a type, after everything else:
 * resistance first, then vulnerability.
 */
export function resolveDamage({
  parts,
  halved,
  defenses,
  resistsAll,
}: Readonly<Damage>): DamageResult {
  const rolled = new Map<DamageType, number>();
  for (const { dice, type, bonuses, rolls } of parts) {
    if (rolls.length === 0) throw new Error('The damage has not been rolled');
    const amount = sum(rolls) + dice.modifier + sumBonuses(bonuses);
    rolled.set(type, (rolled.get(type) ?? 0) + amount);
  }

  const types = [...rolled].map(([type, amount]) => {
    const total = Math.max(0, amount);
    let taken = halved.reduce((left) => Math.floor(left / 2), total);
    if (resistsAll || defenses.resistances.includes(type)) {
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
): Pipeline<Damage, CombatRefusal> {
  const pipeline = new Pipeline<Damage, CombatRefusal>();
  pipeline.use({
    label: 'Roll the damage',
    source: COMBAT_RULES,
    order: damageOrder.roll,
    middleware: async (ctx) => {
      const { critical, parts } = ctx.value;
      const thrown = parts.map(({ dice, rolls }) =>
        rolls.length > 0
          ? rolls
          : rollDice(
              { ...dice, count: dice.count * (critical ? 2 : 1) },
              roller,
            ).rolls,
      );
      ctx.update((draft) => {
        thrown.forEach((rolls, index) => {
          draft.parts[index].rolls = [...rolls];
        });
      });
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

export function createHealing({
  target,
  dice,
  bonuses = [],
}: HealingRequest): Healing {
  return {
    target,
    dice: dice === undefined ? null : read(dice),
    bonuses,
    rolls: [],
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
