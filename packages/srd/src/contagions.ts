import type { Creature, CreatureType, Sheet } from '@fdw-dnd5/character';
import {
  applyEffect,
  endEffect,
  exhaust,
  findCombatant,
  valueOf,
  type Combat,
  type CombatState,
  type CombatTest,
  type Combatant,
  type Context,
  type Damage,
  type Result,
  type Trait,
} from '@fdw-dnd5/combat';
import {
  lasting,
  type ActiveEffect,
  type Condition,
  type Duration,
  type Modifiers,
} from '@fdw-dnd5/effects';
import { rollDice } from '@fdw-tgk/dice';
import type { Name } from './lib/types.js';

const DAY: Duration = { amount: 1, unit: 'day' };
const YEAR: Duration = { amount: 365, unit: 'day' };
const MINUTE: Duration = { amount: 1, unit: 'minute' };
const INCUBATION = '1d4';
const RECUPERATION_DIFFICULTY = 15;
/** How many of these saves get rid of Cackle Fever. */
const RECOVERIES = 3;
/** The days of ointment that cure Sight Rot. */
const DOSES = 3;

interface Contagion {
  /** Those it affects. */
  affects: readonly CreatureType[];
  /** Species spared all the same. */
  spares?: readonly string[];
  /** To avoid it, then to fight it. */
  difficulty: { avoid: number; fight: number };
  /** Whether it shows only after 1d4 days. */
  incubates: boolean;
  conditions?: readonly Condition[];
}

const CONTAGION_RULES = {
  'cackle-fever': {
    affects: ['humanoid'],
    spares: ['gnome'],
    difficulty: { avoid: 10, fight: 13 },
    incubates: true,
  },
  'sewer-plague': {
    affects: ['humanoid'],
    difficulty: { avoid: 11, fight: 11 },
    incubates: true,
  },
  'sight-rot': {
    affects: ['beast', 'humanoid'],
    difficulty: { avoid: 15, fight: 15 },
    incubates: false,
    conditions: ['blinded'],
  },
} satisfies Record<string, Contagion>;

export type ContagionId = keyof typeof CONTAGION_RULES;

export const CONTAGION_NAMES: Readonly<Record<ContagionId, Name>> = {
  'cackle-fever': { en: 'Cackle Fever', fr: 'Fièvre du ricanement' },
  'sewer-plague': { en: 'Sewer Plague', fr: 'Peste des égouts' },
  'sight-rot': { en: 'Sight Rot', fr: 'Pourriture oculaire' },
};

/** The effects that go with the contagions. */
const RECUPERATED = 'recuperated';
const LAUGHTER = 'cackle-laughter';
const OINTMENT = 'sight-rot-ointment';
const spared = (contagion: ContagionId) => `${contagion}:spared`;

const effectOf = ({ effects }: Combatant, id: string) =>
  effects.find((effect) => effect.id === id);

const daysLeft = ({ data }: ActiveEffect) => Number(data['days']);

/** The saving throw against a contagion, better for who has recuperated. */
async function resist<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  difficulty: number,
): Promise<CombatTest> {
  const isRested = effectOf(findCombatant(ctx.value, id), RECUPERATED);
  return valueOf(
    ctx,
    await combat.save(ctx, id, {
      ability: 'constitution',
      difficulty,
      situation: { advantage: isRested ? [RECUPERATED] : [] },
    }),
  );
}

/** One more level of exhaustion, and what the contagion changes from then on. */
function weaken(
  combatant: Combatant,
  { id, source, data }: ActiveEffect,
  modifiers: Modifiers,
): Combatant {
  return exhaust(
    applyEffect(combatant, {
      id,
      source,
      data: { ...data, days: 0 },
      modifiers,
    }),
  );
}

/** One day less before it shows; whether it was still incubating. */
function incubate<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  effect: ActiveEffect,
  modifiers: Modifiers,
): boolean {
  const days = daysLeft(effect);
  if (days === 0) return false;
  combat.change(ctx, id, (value) => {
    if (days === 1) return weaken(value, effect, modifiers);
    const data = { ...effect.data, days: days - 1 };
    return applyEffect(value, { ...effect, data });
  });
  return true;
}

/**
 * What the contagions do, for the `traits` of `Combat`. They follow the events
 * that the game tells with `Combat.happen`: `dawn`, each day, and `long-rest`,
 * which `longRest` tells.
 */
export const CONTAGIONS = {
  'cackle-fever': {
    definition: {
      onHurt: {
        apply: async (ctx, effect, combat) => {
          const { target: id, result } = ctx.value.pending.damage as Damage;
          const { exhaustion } = findCombatant(ctx.value, id);
          const hurts = result?.types.some(
            ({ type, taken }) => type !== 'psychic' && taken > 0,
          );
          if (daysLeft(effect) > 0 || exhaustion === 0 || !hurts) return;
          const { fight } = CONTAGION_RULES['cackle-fever'].difficulty;
          const save = await resist(combat, ctx, id, fight);
          if (save.result?.success) return;
          const parts = [{ dice: '1d10', type: 'psychic' as const }];
          valueOf(ctx, await combat.damage(ctx, { target: id, parts }));
          combat.apply(ctx, id, {
            id: LAUGHTER,
            until: lasting(MINUTE),
            conditions: ['incapacitated'],
            save: { ability: 'constitution', difficulty: fight, phase: 'end' },
          });
        },
      },
      onEvent: {
        dawn: (ctx, effect, combat, id) => {
          incubate(combat, ctx, id, effect, { exhaustion: 1 });
        },
        'long-rest': async (ctx, effect, combat, id) => {
          const { fight } = CONTAGION_RULES['cackle-fever'].difficulty;
          const save = await resist(combat, ctx, id, fight);
          if (!save.result?.success) return;
          const successes = Number(effect.data['successes']) + 1;
          if (successes < RECOVERIES) {
            const data = { ...effect.data, successes };
            combat.change(ctx, id, (value) =>
              applyEffect(value, { ...effect, data }),
            );
            return;
          }
          combat.change(ctx, id, (value) =>
            cureContagion(value, 'cackle-fever'),
          );
          combat.apply(ctx, id, {
            id: spared('cackle-fever'),
            until: lasting(YEAR),
          });
        },
      },
    },
  },
  'sewer-plague': {
    definition: {
      onEvent: {
        dawn: async (ctx, effect, combat, id) => {
          if (incubate(combat, ctx, id, effect, { restless: true })) return;
          const { fight } = CONTAGION_RULES['sewer-plague'].difficulty;
          const save = await resist(combat, ctx, id, fight);
          combat.change(ctx, id, (value) => {
            if (!save.result?.success) return exhaust(value);
            const better = exhaust(value, -1);
            return better.exhaustion === 0
              ? cureContagion(better, 'sewer-plague')
              : better;
          });
        },
      },
    },
  },
} satisfies Record<string, Trait>;

/** Whether a contagion can affect a creature, whatever it is immune to. */
function isAffected(
  creature: Creature & Partial<Pick<Sheet, 'species'>>,
  contagion: ContagionId,
): boolean {
  const { affects, spares = [] }: Contagion = CONTAGION_RULES[contagion];
  const { type = 'humanoid', species } = creature;
  return affects.includes(type) && !(species && spares.includes(species));
}

/**
 * Infects a creature, without a saving throw, as a tainted potion does. Refused
 * for a creature that it does not affect, or that has it already.
 */
export function infect<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  contagion: ContagionId,
): Promise<Result<void>> {
  return combat.action(ctx, `Contagion: ${contagion}`, async (child) => {
    const victim = findCombatant(child.value, id);
    const isImmune = victim.effects.some(
      (effect) => effect.id === spared(contagion) && effect.source === null,
    );
    if (
      victim.dead ||
      isImmune ||
      effectOf(victim, contagion) ||
      !isAffected(victim.creature, contagion)
    ) {
      child.refuse({ code: 'combat.no-effect', detail: { id } });
    }
    const { incubates, conditions = [] }: Contagion =
      CONTAGION_RULES[contagion];
    const days = incubates ? rollDice(INCUBATION, combat.roller).total : 0;
    combat.apply(child, id, {
      id: contagion,
      conditions: [...conditions],
      data: { days, successes: 0, doses: 0 },
    });
  });
}

/**
 * The saving throw of a creature that a contagion may reach: tainted water,
 * filth, or a `carrier`, from whom it then catches nothing for a day once it
 * succeeds. `null` when nothing can happen.
 */
export function contract<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  contagion: ContagionId,
  { carrier = null }: { carrier?: string | null } = {},
): Promise<Result<CombatTest | null>> {
  return combat.action(ctx, `Contagion: ${contagion}`, async (child) => {
    const victim = findCombatant(child.value, id);
    const isSpared = victim.effects.some(
      ({ id: effect, source }) =>
        effect === spared(contagion) && (source === null || source === carrier),
    );
    if (
      victim.dead ||
      isSpared ||
      effectOf(victim, contagion) ||
      !isAffected(victim.creature, contagion)
    ) {
      return null;
    }
    const { avoid } = CONTAGION_RULES[contagion].difficulty;
    const save = await resist(combat, child, id, avoid);
    if (!save.result?.success) {
      valueOf(child, await infect(combat, child, id, contagion));
    } else if (carrier !== null) {
      combat.apply(child, id, {
        id: spared(contagion),
        source: carrier,
        until: lasting(DAY),
      });
    }
    return save;
  });
}

/** Ends a contagion, with the exhaustion that lasts as long as it does. */
export function cureContagion(
  combatant: Combatant,
  contagion: ContagionId,
): Combatant {
  const effect = effectOf(combatant, contagion);
  if (!effect) return combatant;
  const cured = endEffect(
    endEffect(combatant, contagion),
    contagion === 'cackle-fever' ? LAUGHTER : OINTMENT,
  );
  const kept = effect.modifiers.exhaustion ?? 0;
  return kept > 0 ? exhaust(cured, -kept) : cured;
}

/**
 * After 3 days of rest: a success gives advantage against the contagions for a
 * day.
 */
export function recuperate<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
): Promise<Result<CombatTest>> {
  return combat.action(ctx, 'Recuperate', async (child) => {
    const save = await resist(combat, child, id, RECUPERATION_DIFFICULTY);
    if (save.result?.success) {
      combat.apply(child, id, { id: RECUPERATED, until: lasting(DAY) });
    }
    return save;
  });
}

/**
 * Puts on the eyes the ointment that a herbalism kit makes in an hour: Sight
 * Rot does nothing for a day, and is over after the third one. Refused while
 * the last one still acts.
 */
export function applyOintment<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
): Promise<Result<void>> {
  return combat.action(ctx, 'Apply an ointment', async (child) => {
    const patient = findCombatant(child.value, id);
    const rot = effectOf(patient, 'sight-rot');
    if (!rot || effectOf(patient, OINTMENT)) {
      return child.refuse({ code: 'combat.no-effect', detail: { id } });
    }
    const doses = Number(rot.data['doses']) + 1;
    combat.apply(child, id, {
      ...rot,
      // Both end together.
      until: doses < DOSES ? null : lasting(DAY),
      data: { ...rot.data, doses },
    });
    combat.apply(child, id, {
      id: OINTMENT,
      until: lasting(DAY),
      modifiers: { suppresses: ['sight-rot'] },
    });
  });
}
