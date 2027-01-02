import type { CreatureType, Skill } from '@fdw-dnd5/character';
import {
  applyEffect,
  damageOrder,
  endEffect,
  findCombatant,
  isAway,
  valueOf,
  type Attack,
  type Combat,
  type CombatState,
  type CombatTest,
  type Context,
  type Damage,
  type EffectHook,
} from '@fdw-dnd5/combat';
import type { Ability, DamageType } from '@fdw-dnd5/core';
import type {
  ActiveEffect,
  Duration,
  Modifiers,
  TurnPoint,
} from '@fdw-dnd5/effects';
import type { Spell, SpellDeeds } from '@fdw-dnd5/magic';
import { before, type IMiddlewareContext } from '@fdw-kit/pipeline';
import { rollDice, type Dice, type Roller } from '@fdw-tgk/dice';

export type Entries = Record<string, Omit<Spell, 'id'>>;

type Rolling<V> = Pick<IMiddlewareContext<V, never>, 'value' | 'update'>;

export const GP = 100;
export const ROUND: Duration = { amount: 1, unit: 'round' };
export const MINUTE: Duration = { amount: 1, unit: 'minute' };
export const TEN_MINUTES: Duration = { amount: 10, unit: 'minute' };
export const hours = (amount: number): Duration => ({ amount, unit: 'hour' });
export const HOUR = hours(1);
export const days = (amount: number): Duration => ({ amount, unit: 'day' });
export const DAY = days(1);

/** The spells that a Greater Restoration ends, by what they say. */
export const RESTORED = ['befuddlement', 'contact-other-plane', 'geas'];

/** Cast at a thing or a place, for the game to say what comes of it. */
export const THING = { object: true };

/** Seen even in the dark, and invisible no more. */
export const OUTLINED: Modifiers = {
  sheds: { bright: 0, dim: 10 },
  voids: ['invisible'],
};

/** Its turn is over as soon as it starts. */
export const HALTED: Modifiers = {
  stops: true,
  denies: ['action', 'bonusAction'],
};

export const RESISTED: readonly DamageType[] = [
  'acid',
  'bludgeoning',
  'cold',
  'fire',
  'lightning',
  'necrotic',
  'piercing',
  'poison',
  'radiant',
  'slashing',
  'thunder',
];

export const BREATHS: readonly DamageType[] = [
  'acid',
  'cold',
  'fire',
  'lightning',
  'poison',
];

export const DAMAGE_TYPES: readonly DamageType[] = [
  ...RESISTED,
  'force',
  'psychic',
];

export const OTHERWORLDLY: readonly CreatureType[] = [
  'aberration',
  'celestial',
  'elemental',
  'fey',
  'fiend',
  'undead',
];

/** Those that a magic circle keeps away. */
export const CIRCLED: readonly CreatureType[] = [
  'celestial',
  'elemental',
  'fey',
  'fiend',
  'undead',
];

const ALL_ABILITIES: readonly Ability[] = [
  'strength',
  'dexterity',
  'constitution',
  'intelligence',
  'wisdom',
  'charisma',
];

const from = <K extends string>(
  keys: readonly K[],
  deeds: (key: K) => SpellDeeds,
): Record<string, SpellDeeds> =>
  Object.fromEntries(keys.map((key) => [key, deeds(key)]));

/** An option for each type of damage. */
export const byType = (
  types: readonly DamageType[],
  deeds: (type: DamageType) => SpellDeeds,
) => from(types, deeds);

/** An option for each ability. */
export const byAbility = (
  deeds: (ability: Ability) => SpellDeeds,
  abilities = ALL_ABILITIES,
) => from(abilities, deeds);

/** An option for each skill. */
export const bySkill = (skills: readonly Skill[]) => from(skills, () => ({}));

/** Advantage or disadvantage on the tests that `counts`, all by default. */
export function onTests(
  mode: 'advantage' | 'disadvantage',
  counts: (test: CombatTest, effect: ActiveEffect) => boolean = () => true,
): EffectHook<CombatTest> {
  return {
    apply: (ctx, effect) => {
      if (!counts(ctx.value as CombatTest, effect)) return;
      ctx.update((draft) => {
        draft[mode].push(effect.id);
      });
    },
  };
}

/** Adds a d4 to the tests that `counts`, or takes it off. */
export function addsDie(
  counts: (test: CombatTest, effect: ActiveEffect) => boolean,
  sign: 1 | -1 = 1,
): EffectHook<CombatTest> {
  return {
    apply: (ctx, effect, { roller }) => {
      if (!counts(ctx.value as CombatTest, effect)) return;
      const value = sign * rollDice('1d4', roller).total;
      ctx.update((draft) => {
        draft.bonuses.push({ label: effect.id, value });
      });
    },
  };
}

/** Whether who attacks sees its target. */
export const seesTarget = ({ roller, target }: CombatTest): boolean =>
  !target?.unseen?.includes('target') &&
  !roller.effects.some(({ conditions }) => conditions.includes('blinded'));

/** Whether who attacks does not need its eyes, or sees things as they are. */
export function seesThrough({ roller, target }: CombatTest): boolean {
  const { blindsight = 0, truesight = 0 } = roller.senses;
  return Math.max(blindsight, truesight) >= (target?.distance ?? 0);
}

/** How many levels above its own a spell was cast. */
export const grownBy = ({ data }: ActiveEffect) => data['times'] as number;

/** That of a magic weapon. */
export function magicBonus({ level }: ActiveEffect['data']): number {
  if ((level as number) >= 6) return 3;
  return (level as number) >= 3 ? 2 : 1;
}

/** Adds dice to some damage before its roll. */
export function addDice(
  ctx: Rolling<Damage>,
  source: string,
  dice: string,
  type: DamageType,
): void {
  const [count, faces] = dice.split('d').map(Number);
  ctx.update((draft) => {
    draft.parts.push({
      dice: { count, faces, modifier: 0 },
      type,
      bonuses: [],
      rolls: [],
      source,
    });
  });
}

/** Takes a die off the first damage already rolled, down to `least`. */
export function lessen(
  ctx: Rolling<Damage>,
  label: string,
  dice: string,
  roller: Roller,
  least: number,
): void {
  const { total } = rollDice(dice, roller);
  const [part] = ctx.value.parts;
  const worth = [
    ...part.rolls,
    part.dice.modifier,
    ...part.bonuses.map(({ value }) => value),
  ].reduce((sum, value) => sum + value, 0);
  const value = -Math.min(total, Math.max(0, worth - least));
  ctx.update(({ parts }) => {
    parts[0].bonuses.push({ label, value });
  });
}

/** A d6 more each time that who put the mark hits its bearer. */
export function markedBy(type: DamageType): EffectHook<Damage> {
  return {
    order: before(damageOrder.roll),
    apply: (ctx, { id, source }) => {
      const { strike, spell, bearers, fixed } = ctx.value;
      const isHit = strike !== null || spell?.hit === true;
      if (isHit && !fixed && bearers.attacker?.id === source) {
        addDice(ctx, id, '1d6', type);
      }
    },
  };
}

/** Attacks with some weapons, and the ability that casts the spell. */
export function withAbility(
  counts: (weapon: string, effect: ActiveEffect) => boolean,
): EffectHook<CombatState> {
  return {
    apply: (ctx, effect) => {
      const { request } = ctx.value.pending.attack as Attack;
      if (request.ability || !counts(request.weapon, effect)) return;
      ctx.update(({ pending }) => {
        (pending.attack as Attack).request.ability = effect.data[
          'ability'
        ] as Ability;
      });
    },
  };
}

/** Hurts the bearer of a spell in its own turn. */
export async function torment(
  ctx: Context<CombatState>,
  { id, source, level = 0 }: ActiveEffect,
  combat: Combat,
  { count, faces }: Omit<Dice, 'modifier'>,
  type: DamageType,
): Promise<void> {
  const target = ctx.value.turn.current as string;
  const attacker =
    source !== null && Object.hasOwn(ctx.value.combatants, source)
      ? source
      : null;
  const request = {
    target,
    attacker,
    spell: { id, level, hit: false },
    parts: [{ dice: `${count}d${faces}`, type }],
  };
  valueOf(ctx, await combat.damage(ctx, request));
}

/** A saving throw against a spell under way. */
export async function saves(
  ctx: Context<CombatState>,
  { id, level = 0, data }: ActiveEffect,
  combat: Combat,
  target: string,
  ability: Ability,
  situation: { advantage?: string[] } = {},
): Promise<boolean> {
  const test = await combat.save(ctx, target, {
    ability,
    difficulty: data['difficulty'] as number,
    situation,
    spell: { id, level },
  });
  return valueOf(ctx, test).result?.success === true;
}

/** The same, which ends the effect; `true` too when it is already over. */
export async function resist(
  ctx: Context<CombatState>,
  effect: ActiveEffect,
  combat: Combat,
  target: string,
  ability: Ability,
  situation?: { advantage?: string[] },
): Promise<boolean> {
  const { dead, effects } = findCombatant(ctx.value, target);
  const isThere = effects.some(
    ({ id, source }) => id === effect.id && source === effect.source,
  );
  if (dead || !isThere) return true;
  if (!(await saves(ctx, effect, combat, target, ability, situation))) {
    return false;
  }
  combat.change(ctx, target, (value) =>
    endEffect(value, effect.id, effect.source),
  );
  return true;
}

/** Whether a bond is stretched too far, or its maker is gone. */
export function isTooFar(
  { value }: Context<CombatState>,
  combat: Combat,
  a: string,
  b: string,
): boolean {
  if (!Object.hasOwn(value.combatants, b)) return true;
  const isApart = [a, b].some((id) => isAway(findCombatant(value, id)));
  return isApart || (combat.distance(value, a, b) ?? 0) > 60;
}

/** The damage that has just been taken. */
export const damageTaken = ({ value }: { value: CombatState }) =>
  value.pending.damage as Damage;

/** Whether an effect that lasts until a turn ends with this one. */
export function isOver(
  { turn }: CombatState,
  { until }: Pick<ActiveEffect, 'until'>,
): boolean {
  const { id, round } = until as TurnPoint;
  return id === turn.current && round === turn.round;
}

/** Whether an effect was put in this very turn, even as it started. */
export const isNew = (
  { turn }: CombatState,
  { data }: Pick<ActiveEffect, 'data'>,
): boolean => data['since'] === `${turn.current}:${turn.round}`;

/** Whose turn it is, for what its own effects do then. */
export const bearerOf = ({ value }: { value: CombatState }) =>
  value.turn.current as string;

/** Whether an effect is only that of who resisted. */
export const hasResisted = ({ data }: Pick<ActiveEffect, 'data'>): boolean =>
  data['resisted'] === true;

/** Those who have resisted a spell of the same caster, for a while. */
export const unlessResisted =
  (spell: string): NonNullable<Spell['immune']> =>
  ({ effects }, { caster }) =>
    effects.some(
      (effect) =>
        effect.id === spell && effect.source === caster && hasResisted(effect),
    );

/** The ordeal of who comes back from the dead: one less at each long rest. */
export const ORDEAL = {
  effect: { data: { penalty: 4 } },
  definition: {
    onTest: {
      apply: (ctx, { id, data }) => {
        const value = -(data['penalty'] as number);
        ctx.update((draft) => {
          draft.bonuses.push({ label: id, value });
        });
      },
    },
    onEvent: {
      'long-rest': (ctx, effect, combat, id) => {
        const penalty = (effect.data['penalty'] as number) - 1;
        const data = { ...effect.data, penalty };
        combat.change(ctx, id, (value) =>
          penalty === 0
            ? endEffect(value, effect.id, effect.source)
            : applyEffect(value, { ...effect, data }),
        );
      },
    },
  },
} satisfies Pick<Spell, 'effect' | 'definition'>;

/** Who is dominated tries to resist each time that it is hurt. */
export const dominates: Spell['definition'] = {
  onHurt: {
    apply: async (ctx, effect, combat) => {
      await resist(ctx, effect, combat, damageTaken(ctx).target, 'wisdom');
    },
  },
};

/**
 * A saving throw at the end of each turn of the bearer, until three of them end
 * alike: three successes end the effect, and three failures change it for good.
 */
export function untilThree(
  ability: Ability,
  settled: Partial<ActiveEffect> = {},
): EffectHook<CombatState> {
  return {
    apply: async (ctx, effect, combat) => {
      const { data } = effect;
      if (data['resisted'] === true || data['failures'] === 3) return;
      const id = ctx.value.turn.current as string;
      const isSaved = await saves(ctx, effect, combat, id, ability);
      const key = isSaved ? 'successes' : 'failures';
      const count = Number(data[key] ?? 0) + 1;
      if (isSaved && count === 3) {
        combat.change(ctx, id, (value) =>
          endEffect(value, effect.id, effect.source),
        );
        return;
      }
      combat.apply(ctx, id, {
        ...effect,
        ...(count === 3 && settled),
        data: { ...data, [key]: count },
      });
    },
  };
}
