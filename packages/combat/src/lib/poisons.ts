import { toolCheck, type Situation } from '@fdw-dnd5/character';
import {
  hasCondition,
  lasting,
  removeEffect,
  type ActiveEffect,
  type Condition,
  type Duration,
} from '@fdw-dnd5/effects';
import type { Weapon } from '@fdw-dnd5/equipment';
import { after } from '@fdw-kit/pipeline';
import { parseDice, rollDice } from '@fdw-tgk/dice';
import { attackOrder, type Combat } from './combat.js';
import { checkCount, findWeapon } from './combatant.js';
import { removeCondition, withEffects } from './conditions.js';
import { damageOrder, resolveDamage } from './damage.js';
import type { Trait, Traits } from './definitions.js';
import { findCombatant, valueOf, type Context, type Result } from './state.js';
import { combatTest } from './tests.js';
import type {
  Attack,
  CombatState,
  CombatTest,
  Combatant,
  Cost,
  Damage,
  DamageResult,
} from './types.js';

/** What a poison leaves on who fails its saving throw: poisoned, at least. */
export interface Poisoning {
  /** Until it is cured without it; `dice` for a length rolled each time. */
  lasts?: Duration | { dice: string; unit: Duration['unit'] };
  /** What it has besides, as long as it is poisoned this way. */
  conditions?: readonly Condition[];
  /** The same, only for who fails by 5 or more. */
  worse?: readonly Condition[];
  /** What wakes it up: a wound, or someone who shakes it. */
  wakes?: readonly ('damage' | 'shake')[];
  halvesSpeed?: boolean;
  /** Ends it on a new saving throw, at the end of each turn. */
  repeatsSave?: boolean;
}

/** A dose of poison. Plain data. */
export interface Poison {
  id: string;
  /** How it reaches its victim. */
  kind: 'contact' | 'ingested' | 'inhaled' | 'injury';
  /**
   * Of the constitution saving throw. `null` for a poison that only adds its
   * damage to that of the weapon it is on.
   */
  difficulty: number | null;
  damage?: string;
  /** A success still takes half of the damage. */
  half?: boolean;
  /** Nothing gives back the hit points it takes, while it lasts. */
  unhealable?: boolean;
  /** What a failure leaves. */
  poisoned?: Poisoning;
  /** The save comes again; each failure hurts, some successes end it. */
  relapse?: { on: 'turn-start' | 'dawn'; damage: string; successes: number };
  /** The event it waits for to act: `midnight`. */
  waits?: string;
  /** How long it stays on a weapon; until a wound by default. */
  keeps?: Duration;
  /** How many pieces of ammunition a dose covers; 1 by default. */
  pieces?: number;
}

/** By id. */
export type Poisons = Readonly<Record<string, Poison>>;

/** What a poison did to a creature. */
export interface Exposure {
  /** `null` while it waits. */
  save: CombatTest | null;
  damage: Damage | null;
}

/** The effect on who has coated a weapon; its source is what is coated. */
export const COATED = 'coated-weapon';

/** Failed by as much, some poisons are worse. */
const BADLY = 5;
const HARVEST_DIFFICULTY = 20;
const POISONERS_KIT = {
  id: 'poisoners-kit',
  ability: 'intelligence',
} as const;

const isVenom = ({ data }: ActiveEffect) => data['venom'] === true;

const waits = ({ data }: ActiveEffect) => data['waits'] === true;

/** Immune to the condition, by nature or because it is petrified. */
const isImmune = (combatant: Combatant) =>
  combatant.defenses.conditions.includes('poisoned') ||
  hasCondition(combatant, 'petrified');

/** What a coat is on: the ammunition of a weapon, or the weapon. */
const coatedPart = ({ id, properties, ammunition }: Weapon) =>
  properties.includes('ammunition') ? (ammunition ?? id) : id;

/** Whether damage goes through the skin. */
const isWound = ({ types }: DamageResult) =>
  types.some(
    ({ type, taken }) =>
      (type === 'piercing' || type === 'slashing') && taken > 0,
  );

/** Changes one of the effects of a combatant, if it still has it. */
function updateEffect(
  combatant: Combatant,
  { id, source }: ActiveEffect,
  fn: (effect: ActiveEffect) => ActiveEffect,
): Combatant {
  return {
    ...combatant,
    effects: combatant.effects.map((effect) =>
      effect.id === id && effect.source === source ? fn(effect) : effect,
    ),
  };
}

function endOne(combatant: Combatant, { id, source }: ActiveEffect): Combatant {
  return withEffects(combatant, removeEffect(combatant.effects, id, source));
}

/** Wakes up who a poison put to sleep; it is still poisoned. */
function awaken(combatant: Combatant, by: 'damage' | 'shake'): Combatant {
  return combatant.effects
    .filter(
      ({ conditions, data }) =>
        conditions.includes('unconscious') &&
        Array.isArray(data['wakes']) &&
        data['wakes'].includes(by),
    )
    .reduce(
      (value, sleep) =>
        updateEffect(value, sleep, (effect) => ({
          ...effect,
          conditions: effect.conditions.filter(
            (condition) => condition !== 'unconscious',
          ),
        })),
      combatant,
    );
}

/** Rolls the save of a poison, then its damage. */
async function strike<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  { difficulty, half, poisoned }: Poison,
  dice: string | undefined,
  {
    by,
    situation,
  }: { by: string | null; situation?: Omit<Situation, 'difficulty'> },
): Promise<{ save: CombatTest; damage: Damage | null; saved: boolean }> {
  const save = valueOf(
    ctx,
    await combat.save(ctx, id, {
      ability: 'constitution',
      difficulty: difficulty as number,
      against: poisoned ? ['poisoned'] : [],
      situation,
    }),
  );
  const saved = save.result?.success === true;
  const damage =
    dice === undefined || (saved && !half)
      ? null
      : valueOf(
          ctx,
          await combat.damage(ctx, {
            target: id,
            attacker: by,
            halved: saved ? ['save'] : [],
            parts: [{ dice, type: 'poison' }],
          }),
        );
  return { save, damage, saved };
}

/** What a failed save leaves on a creature. */
function lingering(
  { id, difficulty, poisoned, unhealable }: Poison,
  source: string | null,
  { save, damage }: { save: CombatTest; damage: Damage | null },
  combat: Pick<Combat, 'roller'>,
) {
  const { lasts, wakes, halvesSpeed, repeatsSave } = poisoned ?? {};
  const total = save.result?.total ?? null;
  const badly = total !== null && total <= (difficulty as number) - BADLY;
  return {
    id,
    source,
    until:
      lasts &&
      lasting(
        'dice' in lasts
          ? {
              amount: rollDice(lasts.dice, combat.roller).total,
              unit: lasts.unit,
            }
          : lasts,
      ),
    save: repeatsSave
      ? {
          ability: 'constitution' as const,
          difficulty: difficulty as number,
          phase: 'end' as const,
        }
      : null,
    conditions: poisoned
      ? [
          'poisoned' as const,
          ...(poisoned.conditions ?? []),
          ...((badly && poisoned.worse) || []),
        ]
      : [],
    modifiers: {
      ...(halvesSpeed && { halvesSpeed }),
      ...(unhealable && { wounds: damage?.result?.total ?? 0 }),
    },
    data: { venom: true, successes: 0, ...(wakes && { wakes: [...wakes] }) },
  };
}

/**
 * Subjects a creature to a dose of poison: its saving throw, its damage, and
 * what lasts, which `poisonTraits` makes act. How it was touched, breathed or
 * swallowed is up to the game. `by` is who gave it.
 */
export function expose<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  poison: Poison,
  {
    by = null,
    situation,
  }: { by?: string | null; situation?: Omit<Situation, 'difficulty'> } = {},
): Promise<Result<Exposure>> {
  if (poison.difficulty === null) {
    throw new Error(`"${poison.id}" only acts with the weapon it is on`);
  }
  return combat.action(ctx, `Poison: ${poison.id}`, async (child) => {
    if (findCombatant(child.value, id).dead) {
      child.refuse({ code: 'combat.dead', detail: { id } });
    }
    if (poison.waits) {
      combat.apply(child, id, {
        id: poison.id,
        source: by,
        data: { venom: true, waits: true },
      });
      return { save: null, damage: null };
    }
    const struck = await strike(combat, child, id, poison, poison.damage, {
      by,
      situation,
    });
    const { save, damage, saved } = struck;
    const victim = findCombatant(child.value, id);
    const { poisoned, relapse } = poison;
    if (
      !saved &&
      !victim.dead &&
      (poisoned ? !isImmune(victim) : relapse !== undefined)
    ) {
      combat.apply(child, id, lingering(poison, by, struck, combat));
    }
    return { save, damage };
  });
}

/** The save that comes again, for a poison that goes on. */
async function relapse<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  effect: ActiveEffect,
  poison: Poison,
): Promise<void> {
  const { damage: dice, successes } = poison.relapse as NonNullable<
    Poison['relapse']
  >;
  const { saved, damage } = await strike(
    combat,
    ctx,
    id,
    { ...poison, half: false },
    dice,
    { by: null },
  );
  const count = Number(effect.data['successes']) + (saved ? 1 : 0);
  const taken = damage?.result?.total ?? 0;
  combat.change(ctx, id, (value) =>
    count >= successes
      ? endOne(value, effect)
      : updateEffect(value, effect, ({ modifiers, data, ...rest }) => ({
          ...rest,
          modifiers: poison.unhealable
            ? { ...modifiers, wounds: Number(modifiers.wounds) + taken }
            : modifiers,
          data: { ...data, successes: count },
        })),
  );
}

function traitOf(poison: Poison): Trait {
  const { relapse: again, waits: event, poisoned } = poison;
  return {
    definition: {
      bySource: true,
      ...(poisoned?.wakes?.includes('damage') && {
        onHurt: {
          apply: (ctx, _effect, combat) => {
            const { target } = ctx.value.pending.damage as Damage;
            combat.change(ctx, target, (value) => awaken(value, 'damage'));
          },
        },
      }),
      ...(again?.on === 'turn-start' && {
        onTurnStart: {
          apply: (ctx, effect, combat) =>
            relapse(
              combat,
              ctx,
              ctx.value.turn.current as string,
              effect,
              poison,
            ),
        },
      }),
      onEvent: {
        ...(again?.on === 'dawn' && {
          dawn: (ctx, effect, combat, id) =>
            relapse(combat, ctx, id, effect, poison),
        }),
        ...(event && {
          [event]: async (ctx, effect, combat, id) => {
            combat.change(ctx, id, (value) => endOne(value, effect));
            const now = { ...poison, waits: undefined };
            const { source: by } = effect;
            valueOf(ctx, await expose(combat, ctx, id, now, { by }));
          },
        }),
      },
    },
  };
}

/** The poison on what an attack was made with, if any. */
function coatOf(
  poisons: Poisons,
  { source, data }: ActiveEffect,
  weapon: Weapon,
) {
  if (source !== coatedPart(weapon)) return null;
  const id = data['poison'] as string;
  if (!Object.hasOwn(poisons, id)) throw new Error(`Unknown poison "${id}"`);
  return poisons[id];
}

/** What a coated weapon does to who it wounds. */
function coatedTrait(poisons: Poisons): Trait {
  return {
    definition: {
      bySource: true,
      onDamageDealt: {
        order: after(damageOrder.roll),
        apply: (ctx, effect, { roller }) => {
          const { strike: hit, critical } = ctx.value;
          const poison = hit && coatOf(poisons, effect, hit.weapon);
          if (
            !poison?.damage ||
            poison.difficulty !== null ||
            !isWound(resolveDamage(ctx.value))
          ) {
            return;
          }
          const dice = parseDice(poison.damage);
          const count = dice.count * (critical ? 2 : 1);
          const { rolls } = rollDice({ ...dice, count }, roller);
          ctx.update((draft) => {
            draft.parts.push({
              dice,
              type: 'poison',
              bonuses: [],
              rolls,
              source: poison.id,
            });
          });
        },
      },
      onAttack: {
        order: after(attackOrder.damage),
        apply: async (ctx, effect, combat) => {
          const { request, damage } = ctx.value.pending.attack as Attack;
          const { attacker, target } = request;
          const striker = findCombatant(ctx.value, attacker);
          const weapon = findWeapon(striker, request.weapon);
          const poison = coatOf(poisons, effect, weapon);
          if (!poison) return;
          const wounds = damage?.result ? isWound(damage.result) : false;
          const left = Number(effect.data['pieces']) - 1;
          // An arrow is gone, hit or miss; a blade keeps its poison.
          if (weapon.properties.includes('ammunition') && left > 0) {
            combat.change(ctx, attacker, (value) =>
              updateEffect(value, effect, ({ data, ...rest }) => ({
                ...rest,
                data: { ...data, pieces: left },
              })),
            );
          } else if (wounds || weapon.properties.includes('ammunition')) {
            combat.change(ctx, attacker, (value) => endOne(value, effect));
          }
          if (
            wounds &&
            poison.difficulty !== null &&
            !findCombatant(ctx.value, target).dead
          ) {
            const by = attacker;
            valueOf(ctx, await expose(combat, ctx, target, poison, { by }));
          }
        },
      },
    },
  };
}

/**
 * What makes these poisons act, for the `traits` of `Combat`: those that last,
 * and the weapons coated with them. Give all the poisons of the game at once.
 */
export function poisonTraits(poisons: Poisons): Traits {
  return {
    ...Object.fromEntries(
      Object.values(poisons)
        .filter(({ difficulty }) => difficulty !== null)
        .map((poison) => [poison.id, traitOf(poison)]),
    ),
    [COATED]: coatedTrait(poisons),
  };
}

/**
 * Coats a weapon with a dose of a poison that acts by injury, or the next
 * pieces of ammunition that it shoots. The first wound delivers it.
 */
export function coat<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  weapon: string,
  poison: Poison,
  { cost = 'bonusAction' }: { cost?: Cost } = {},
): Promise<Result<void>> {
  if (poison.kind !== 'injury') {
    throw new Error(`"${poison.id}" does not act by injury`);
  }
  const { pieces = 1, keeps } = poison;
  checkCount(`pieces of "${poison.id}"`, pieces, 1);
  return combat.action(ctx, 'Coat a weapon', async (child) => {
    const bearer = findCombatant(child.value, id);
    const coated = findWeapon(bearer, weapon);
    const part = coatedPart(coated);
    const left = coated.properties.includes('ammunition')
      ? Math.min(pieces, bearer.ammunition[part] ?? 0)
      : 1;
    if (left === 0) {
      child.refuse({ code: 'combat.no-ammunition', detail: { weapon } });
    }
    valueOf(child, await combat.spend(child, id, cost));
    combat.apply(child, id, {
      id: COATED,
      source: part,
      until: keeps && lasting(keeps),
      data: { poison: poison.id, pieces: left },
    });
  });
}

/** Shakes awake, as an action, who a poison put to sleep. */
export function shakeAwake<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  target: string,
  { cost = 'action' }: { cost?: Cost } = {},
): Promise<Result<void>> {
  return combat.action(ctx, 'Shake awake', async (child) => {
    valueOf(child, await combat.spend(child, id, cost));
    const sleeper = findCombatant(child.value, target);
    const awake = awaken(sleeper, 'shake');
    if (awake === sleeper) {
      child.refuse({ code: 'combat.no-effect', detail: { id: target } });
    }
    combat.change(child, target, () => awake);
  });
}

/**
 * Ends the poisoned condition, with all that a poison gave along with it, and
 * neutralizes a poison that has not acted yet.
 */
export function curePoison(combatant: Combatant): Combatant {
  if (!combatant.effects.some((effect) => isCurable(effect))) return combatant;
  const effects = combatant.effects.filter(
    (effect) => !(isVenom(effect) && isCurable(effect)),
  );
  return removeCondition({ ...combatant, effects }, 'poisoned');
}

const isCurable = (effect: ActiveEffect) =>
  effect.conditions.includes('poisoned') || waits(effect);

/**
 * Tries to take a dose from a venomous creature, dead or incapacitated, with a
 * poisoner's kit; it takes 1d6 minutes. Who fails by 5 or more is subjected to
 * the poison. The check succeeds when there is a dose, the only one.
 */
export function harvestPoison<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  poison: Poison,
  { situation }: { situation?: Situation } = {},
): Promise<Result<CombatTest>> {
  return combat.action(ctx, 'Harvest poison', async (child) => {
    const harvester = findCombatant(child.value, id);
    const test = toolCheck(harvester.creature, POISONERS_KIT, {
      skill: 'nature',
      difficulty: HARVEST_DIFFICULTY,
      ...situation,
    });
    const made = valueOf(
      child,
      await combat.test(child, combatTest(harvester, test)),
    );
    const { result, difficulty } = made;
    if (
      !result?.success &&
      result?.total != null &&
      result.total <= (difficulty as number) - BADLY
    ) {
      valueOf(child, await expose(combat, child, id, poison));
    }
    return made;
  });
}
