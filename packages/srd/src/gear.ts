import {
  SIZES,
  sizeOf,
  skillCheck,
  type Situation,
  type Skill,
} from '@fdw-dnd5/character';
import {
  canSee,
  combatTest,
  coverBonus,
  endEffect,
  findCombatant,
  formOf,
  ignite,
  isDying,
  isOutside,
  resolveDamage,
  stabilize,
  statusOf,
  strikeDifficulty,
  untilNextTurn,
  valueOf,
  type Combat,
  type CombatState,
  type CombatTest,
  type Context,
  type Cost,
  type Cover,
  type Damage,
  type DamageRequest,
  type Healing,
  type Result,
  type Trait,
} from '@fdw-dnd5/combat';
import {
  conditionsOf,
  createResource,
  hasCondition,
  isIncapacitated,
  lasting,
  type Resource,
} from '@fdw-dnd5/effects';
import type { Weapon } from '@fdw-dnd5/equipment';

const HOUR = 3600;
const TOUCH = 5;
const POTION = '2d4+2';
const BURNING_OIL = 5;

/** What a source of light gives, as the lights of `@fdw-dnd5/space`. */
export interface LightSource {
  /** In feet: the radius of the bright light, or the length of the cone. */
  bright: number;
  /** How much farther the dim light goes. */
  dim: number;
  /** In front of who carries it only. */
  cone?: boolean;
  /** How long it burns, or a flask of oil in it. */
  seconds: number;
  /** The id of what it burns, when it is not itself. */
  fuel?: 'oil';
}

/** `hooded-lantern-lowered` is the same lantern, its hood lowered. */
export const LIGHTS = {
  candle: { bright: 5, dim: 5, seconds: HOUR },
  torch: { bright: 20, dim: 20, seconds: HOUR },
  lamp: { bright: 15, dim: 30, seconds: 6 * HOUR, fuel: 'oil' },
  'bullseye-lantern': {
    bright: 60,
    dim: 60,
    cone: true,
    seconds: 6 * HOUR,
    fuel: 'oil',
  },
  'hooded-lantern': { bright: 30, dim: 30, seconds: 6 * HOUR, fuel: 'oil' },
  'hooded-lantern-lowered': {
    bright: 0,
    dim: 5,
    seconds: 6 * HOUR,
    fuel: 'oil',
  },
} as const satisfies Record<string, LightSource>;

/** A torch in hand, as the weapon it also is. */
export const TORCH: Readonly<Weapon> = {
  id: 'torch',
  category: 'simple',
  ranged: false,
  damage: '1',
  damageType: 'fire',
  properties: [],
};

/** The resource that counts the uses of the healer's kits. */
export const HEALERS_KIT = 'healers-kit';

/** The uses of some healer's kits, for the `resources` of a combatant. */
export function healersKits(count = 1): Resource {
  return createResource({ max: 10 * count });
}

/** What the gear does as long as it lasts, for the `traits` of `Combat`. */
export const GEAR = {
  antitoxin: {
    definition: {
      onTest: {
        apply: (ctx, { id }) => {
          const { kind, against } = ctx.value;
          if (kind !== 'save' || !against.includes('poisoned')) return;
          ctx.update((draft) => {
            draft.advantage.push(id);
          });
        },
      },
    },
  },
  oiled: {
    definition: {
      onDamageTaken: {
        apply: (ctx, { id }) => {
          const burns = ctx.value.parts.some(({ type }) => type === 'fire');
          if (!burns || !hurtsByFire(resolveDamage(ctx.value))) return;
          ctx.update((draft) => {
            draft.parts.push({
              dice: { count: 0, faces: 1, modifier: BURNING_OIL },
              type: 'fire',
              bonuses: [],
              rolls: [],
              source: id,
              whole: true,
            });
          });
        },
      },
      onHurt: {
        apply: (ctx, { id }, combat) => {
          const { target, result } = ctx.value.pending.damage as Damage;
          if (!result || !hurtsByFire(result)) return;
          combat.change(ctx, target, (value) => endEffect(value, id));
        },
      },
    },
  },
  manacles: {
    definition: {
      onTest: {
        apply: (ctx, { id }) => {
          if (ctx.value.kind !== 'attack') return;
          ctx.update((draft) => {
            draft.disadvantage.push(id);
          });
        },
      },
    },
  },
} satisfies Record<string, Trait>;

function hurtsByFire({ types }: NonNullable<Damage['result']>): boolean {
  return types.some(({ type, taken }) => type === 'fire' && taken > 0);
}

/** How close someone is, when no map says it: next to each other. */
interface Reach {
  /** In feet; that of the map by default. */
  distance?: number;
}

function checkReach<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  [from, to]: [string, string],
  { distance }: Reach,
  max: number,
): number {
  const feet = distance ?? combat.distance(ctx.value, from, to) ?? TOUCH;
  if (feet > max) {
    ctx.refuse({
      code: 'combat.out-of-range',
      detail: { distance: feet, max },
    });
  }
  return feet;
}

/**
 * Drinks a Potion of Healing, or gives it `to` a creature next to it, as a
 * bonus action. Taking the potion out of the inventory is up to the game, here
 * and below.
 */
export function drinkPotion<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  {
    to = id,
    cost = 'bonusAction',
    ...reach
  }: Reach & { to?: string; cost?: Cost } = {},
): Promise<Result<Healing>> {
  return combat.action(ctx, 'potion-of-healing', async (child) => {
    checkReach(combat, child, [id, to], reach, TOUCH);
    valueOf(child, await combat.spend(child, id, cost));
    if (findCombatant(child.value, to).dead) {
      child.refuse({ code: 'combat.dead', detail: { id: to } });
    }
    const potion = { target: to, dice: POTION };
    return valueOf(child, await combat.heal(child, potion));
  });
}

/** Drinks an antitoxin, as a bonus action: better saves against poison. */
export function drinkAntitoxin<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  { cost = 'bonusAction' }: { cost?: Cost } = {},
): Promise<Result<void>> {
  return combat.action(ctx, 'antitoxin', async (child) => {
    valueOf(child, await combat.spend(child, id, cost));
    combat.apply(child, id, { id: 'antitoxin', until: { seconds: HOUR } });
  });
}

/** Stabilizes a dying creature with a use of a healer's kit, without a check. */
export function useHealersKit<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  target: string,
  { cost = 'action', ...reach }: Reach & { cost?: Cost } = {},
): Promise<Result<void>> {
  return combat.action(ctx, HEALERS_KIT, async (child) => {
    checkReach(combat, child, [id, target], reach, TOUCH);
    valueOf(child, await combat.utilize(child, id, cost));
    valueOf(child, await combat.use(child, id, HEALERS_KIT));
    if (!isDying(findCombatant(child.value, target))) {
      child.refuse({ code: 'combat.no-effect', detail: { id: target } });
    }
    combat.change(child, target, stabilize);
  });
}

/** How a flask or a net flies. */
export interface Throw extends Reach {
  cost?: Cost;
  /** Of the target. */
  cover?: Cover;
  /** Whether the thrower does not see it, for want of light. */
  unseen?: boolean;
  /** Of the saving throw. */
  situation?: Omit<Situation, 'difficulty'>;
}

/** What something thrown, or stepped on, did. */
export interface Outcome {
  save: CombatTest;
  /** `null` when the save avoids it, or when it only hinders. */
  damage: Damage | null;
}

/** Throws something in place of an attack; gives the save of the target. */
async function throwAt<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  target: string,
  {
    max,
    blindly = false,
    automatic,
  }: { max: number; blindly?: boolean; automatic?: 'success' },
  { cost = 'action', cover, unseen, situation, ...reach }: Throw,
): Promise<CombatTest> {
  const distance = checkReach(combat, ctx, [id, target], reach, max);
  const thrower = findCombatant(ctx.value, id);
  const aimed = findCombatant(ctx.value, target);
  if (aimed.dead) ctx.refuse({ code: 'combat.dead', detail: { id: target } });
  if (cover === 'total') {
    ctx.refuse({ code: 'combat.covered', detail: { target } });
  }
  const isCharmed = conditionsOf(thrower).some(
    ({ condition, source }) => condition === 'charmed' && source === target,
  );
  if (isCharmed) {
    ctx.refuse({ code: 'combat.charmed', detail: { by: target } });
  }
  if (!blindly && (unseen || !canSee(statusOf(thrower), aimed, distance))) {
    ctx.refuse({ code: 'combat.unseen', detail: { id: target } });
  }
  valueOf(ctx, await combat.spendAttack(ctx, id, cost));
  return valueOf(
    ctx,
    await combat.save(ctx, target, {
      ability: 'dexterity',
      difficulty: strikeDifficulty(thrower.creature, 'dexterity'),
      situation: {
        ...situation,
        ...(automatic && { automatic }),
        bonuses: [
          ...(situation?.bonuses ?? []),
          ...(cover ? [coverBonus(cover)] : []),
        ],
      },
    }),
  );
}

const FLASKS = {
  acid: { dice: '2d6', type: 'acid' },
  'alchemists-fire': { dice: '1d4', type: 'fire' },
  'holy-water': { dice: '2d8', type: 'radiant' },
  oil: null,
} as const satisfies Record<string, DamageRequest['parts'][number] | null>;

export type Flask = keyof typeof FLASKS;

/**
 * Throws a flask at a creature within 20 feet, in place of an attack: acid,
 * alchemist's fire, which sets it on fire, holy water, which only hurts the
 * fiends and the undead, or oil, that the next fire makes burn.
 */
export function throwFlask<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  target: string,
  flask: Flask,
  options: Throw = {},
): Promise<Result<Outcome>> {
  return combat.action(ctx, flask, async (child) => {
    const rules = { max: 20, blindly: flask === 'oil' };
    const save = await throwAt(combat, child, id, target, rules, options);
    if (save.result?.success) return { save, damage: null };
    if (flask === 'oil') {
      const until = lasting({ amount: 1, unit: 'minute' });
      combat.apply(child, target, { id: 'oiled', until });
      return { save, damage: null };
    }
    const { type = 'humanoid' } = findCombatant(child.value, target).creature;
    if (flask === 'holy-water' && type !== 'fiend' && type !== 'undead') {
      return { save, damage: null };
    }
    const splash = { target, attacker: id, parts: [FLASKS[flask]] };
    const damage = valueOf(child, await combat.damage(child, splash));
    if (flask === 'alchemists-fire') ignite(combat, child, target);
    return { save, damage };
  });
}

/** Throws a net at a creature within 15 feet, in place of an attack. */
export function throwNet<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  target: string,
  options: Throw = {},
): Promise<Result<CombatTest>> {
  return combat.action(ctx, 'net', async (child) => {
    const size = sizeOf(formOf(findCombatant(child.value, target)));
    const isHuge = SIZES.indexOf(size) >= SIZES.indexOf('huge');
    const rules = { max: 15, ...(isHuge && { automatic: 'success' as const }) };
    const save = await throwAt(combat, child, id, target, rules, options);
    if (!save.result?.success) {
      combat.apply(child, target, {
        id: 'net',
        source: id,
        conditions: ['restrained'],
      });
    }
    return save;
  });
}

interface Bond {
  /** To tie someone up; `null` for what is thrown or stepped on. */
  tie: { skill: Skill; difficulty: number } | null;
  escape: { skill: Skill; difficulty: number };
  /** To break it instead. */
  burst?: number;
  /** Whether someone else may free the creature. */
  others?: boolean;
}

const BONDS = {
  chain: {
    tie: { skill: 'athletics', difficulty: 13 },
    escape: { skill: 'acrobatics', difficulty: 18 },
    burst: 20,
  },
  manacles: {
    tie: { skill: 'sleight-of-hand', difficulty: 13 },
    escape: { skill: 'sleight-of-hand', difficulty: 20 },
    burst: 25,
  },
  rope: {
    tie: { skill: 'sleight-of-hand', difficulty: 10 },
    escape: { skill: 'acrobatics', difficulty: 15 },
    burst: 20,
  },
  net: {
    tie: null,
    escape: { skill: 'athletics', difficulty: 10 },
    others: true,
  },
  'hunting-trap': {
    tie: null,
    escape: { skill: 'athletics', difficulty: 13 },
    others: true,
  },
} as const satisfies Record<string, Bond>;

/** What holds a creature until it is freed. */
export type BondId = keyof typeof BONDS;

/** Pays, then makes a check of a skill. */
async function check<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  { skill, difficulty }: { skill: Skill; difficulty: number },
  situation?: Omit<Situation, 'difficulty'>,
): Promise<CombatTest> {
  const roller = findCombatant(ctx.value, id);
  const test = skillCheck(roller.creature, skill, { ...situation, difficulty });
  return valueOf(ctx, await combat.test(ctx, combatTest(roller, test)));
}

/**
 * Ties up a creature next to it that is grappled, incapacitated or restrained,
 * if the check given back succeeds. A rope or a chain restrains it when it
 * holds its `legs`; manacles hinder its attacks, and restrain it only when they
 * are `fixed` to something.
 */
export function bind<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  target: string,
  bond: 'chain' | 'manacles' | 'rope',
  {
    legs = true,
    fixed = false,
    cost = 'action',
    situation,
    ...reach
  }: Reach & {
    legs?: boolean;
    fixed?: boolean;
    cost?: Cost;
    situation?: Omit<Situation, 'difficulty'>;
  } = {},
): Promise<Result<CombatTest>> {
  return combat.action(ctx, bond, async (child) => {
    checkReach(combat, child, [id, target], reach, TOUCH);
    const captive = findCombatant(child.value, target);
    if (
      !isIncapacitated(captive) &&
      !hasCondition(captive, 'grappled', 'restrained')
    ) {
      child.refuse({ code: 'combat.not-held', detail: { id: target } });
    }
    const size = sizeOf(formOf(captive));
    if (bond === 'manacles' && size !== 'small' && size !== 'medium') {
      child.refuse({ code: 'combat.no-effect', detail: { id: target } });
    }
    valueOf(child, await combat.utilize(child, id, cost));
    const made = await check(combat, child, id, BONDS[bond].tie, situation);
    if (made.result?.success) {
      const restrains = bond === 'manacles' ? fixed : legs;
      combat.apply(child, target, {
        id: bond,
        source: id,
        conditions: restrains ? ['restrained'] : [],
      });
    }
    return made;
  });
}

/**
 * Tries to get out of what holds it: the first of its bonds unless `bond` says
 * which. `burst` breaks a rope, a chain or manacles by strength. `of` is the
 * creature to free from a net or a trap instead of itself. For a key, a blade
 * or a friend who takes their time, end the effect of the name of the bond.
 */
export function escapeBond<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  {
    of = id,
    bond,
    burst = false,
    cost = 'action',
    situation,
    ...reach
  }: Reach & {
    of?: string;
    bond?: BondId;
    burst?: boolean;
    cost?: Cost;
    situation?: Omit<Situation, 'difficulty'>;
  } = {},
): Promise<Result<CombatTest>> {
  return combat.action(ctx, 'Escape a bond', async (child) => {
    checkReach(combat, child, [id, of], reach, TOUCH);
    const held = findCombatant(child.value, of).effects.find(
      (effect) =>
        Object.hasOwn(BONDS, effect.id) && (!bond || effect.id === bond),
    )?.id as BondId | undefined;
    const rules: Bond | undefined = held && BONDS[held];
    if (!held || !rules || (of !== id && !rules.others)) {
      return child.refuse({ code: 'combat.no-effect', detail: { id: of } });
    }
    if (burst && rules.burst === undefined) {
      child.refuse({ code: 'combat.no-effect', detail: { id: of } });
    }
    valueOf(child, await combat.spend(child, id, cost));
    const way =
      burst && rules.burst !== undefined
        ? { skill: 'athletics' as const, difficulty: rules.burst }
        : rules.escape;
    const made = await check(combat, child, id, way, situation);
    if (made.result?.success) {
      combat.change(child, of, (value) => endEffect(value, held));
    } else if (held === 'hunting-trap') {
      const parts = [{ dice: '1', type: 'piercing' as const }];
      valueOf(child, await combat.damage(child, { target: of, parts }));
    }
    return made;
  });
}

/**
 * Closes a hunting trap on who stepped on it, unless its saving throw succeeds.
 * Its chain holds the creature there until it escapes: see `escapeBond`.
 */
export function springTrap<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  { situation }: { situation?: Omit<Situation, 'difficulty'> } = {},
): Promise<Result<Outcome>> {
  return combat.action(ctx, 'hunting-trap', async (child) => {
    const save = valueOf(
      child,
      await combat.save(child, id, {
        ability: 'dexterity',
        difficulty: 13,
        situation,
      }),
    );
    if (save.result?.success) return { save, damage: null };
    const parts = [{ dice: '1d4', type: 'piercing' as const }];
    const damage = valueOf(
      child,
      await combat.damage(child, { target: id, parts }),
    );
    combat.apply(child, id, { id: 'hunting-trap', modifiers: { stops: true } });
    return { save, damage };
  });
}

/** What covers the ground, once spread with `Combat.utilize`. */
export type Spill = 'ball-bearings' | 'burning-oil' | 'caltrops';

/**
 * To be called when a creature enters what covers the ground, or ends its turn
 * in burning oil. It counts once per turn, for each `area` of the game: `null`
 * after that. Burning oil allows no saving throw.
 */
export function crossSpill<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  spill: Spill,
  {
    area = spill,
    situation,
  }: { area?: string; situation?: Omit<Situation, 'difficulty'> } = {},
): Promise<Result<{ save: CombatTest | null; damage: Damage | null } | null>> {
  return combat.action(ctx, spill, async (child) => {
    const mark = `crossed:${area}`;
    const { dead, effects } = findCombatant(child.value, id);
    if (dead || effects.some((effect) => effect.id === mark)) return null;
    if (!isOutside(child.value)) {
      const { current, round } = child.value.turn;
      const until = { id: current as string, round, phase: 'end' as const };
      combat.apply(child, id, { id: mark, until });
    }
    const hurt = async (amount: number, type: 'fire' | 'piercing') =>
      valueOf(
        child,
        await combat.damage(child, {
          target: id,
          parts: [{ dice: `${amount}`, type }],
        }),
      );
    if (spill === 'burning-oil') {
      return { save: null, damage: await hurt(BURNING_OIL, 'fire') };
    }
    const save = valueOf(
      child,
      await combat.save(child, id, {
        ability: 'dexterity',
        difficulty: spill === 'caltrops' ? 15 : 10,
        against: spill === 'caltrops' ? [] : ['prone'],
        situation,
      }),
    );
    if (save.result?.success) return { save, damage: null };
    if (spill === 'ball-bearings') {
      await combat.knockProne(child, id);
      return { save, damage: null };
    }
    const damage = await hurt(1, 'piercing');
    combat.apply(child, id, {
      id: 'caltrops',
      until: untilNextTurn(child.value, id),
      modifiers: { stops: true },
    });
    return { save, damage };
  });
}
