import { abilityModifier } from '@fdw-dnd5/core';
import {
  HEROIC_INSPIRATION,
  ask,
  effectsInTime,
  effectsInTurns,
  elapseEffects,
  inSeconds,
  lasting,
  modifiersOf,
  resourceLeft,
  sumModifiers,
  type Duration,
} from '@fdw-dnd5/effects';
import { rollDice } from '@fdw-tgk/dice';
import type { Combat } from './combat.js';
import {
  addCondition,
  endEffect,
  exhaust,
  removeCondition,
  withEffects,
} from './conditions.js';
import { HIT_DICE, hitDiceLeft } from './hit-dice.js';
import {
  findCombatant,
  isOutside,
  valueOf,
  type Context,
  type Result,
} from './state.js';
import type { CombatState, Combatant } from './types.js';

/** The source of the unconsciousness of who sleeps. */
export const ASLEEP = '@fdw-dnd5/combat:asleep';

/** The names of what a long rest leaves on a creature. */
export const REST_EFFECTS = {
  /** It has finished one: the next one has to wait. */
  rested: 'rested',
  /** It was interrupted, and may resume it. */
  brokenRest: 'broken-rest',
} as const;

const HOUR: Duration = { amount: 1, unit: 'hour' };
const LONG_REST = 8;
const TRANCE = 4;
/** Between two long rests. */
const WAKING: Duration = { amount: 16, unit: 'hour' };

/** A hit die spent in a rest. */
export interface SpentHitDie {
  faces: number;
  /** The one that counts, after Heroic Inspiration. */
  roll: number;
  /** The hit points really gained. */
  regained: number;
}

/** What a rest was. */
export interface Rest {
  /** How long it took. */
  hours: number;
  /** `false` for a long rest that was interrupted. */
  finished: boolean;
  dice: SpentHitDie[];
}

const isSleepless = ({ effects }: Combatant) =>
  modifiersOf(effects, 'sleepless').some(Boolean);

/** Whether an effect spoils its rests, as it does to who is exhausted. */
const isRestless = ({ effects, exhaustion }: Combatant) =>
  exhaustion > 0 && modifiersOf(effects, 'restless').some(Boolean);

/** The hit points that a creature may still regain. */
function lost({ hitPoints, effects }: Combatant): number {
  const { current, max } = hitPoints;
  return Math.max(0, max - sumModifiers(effects, 'wounds') - current);
}

/**
 * Puts to sleep who rests, unless it does not need it: unconscious until some
 * damage, `stopSleeping`, or the end of its long rest.
 */
export function fallAsleep(combatant: Combatant): Combatant {
  if (combatant.dead || isSleepless(combatant)) return combatant;
  return addCondition(combatant, {
    condition: 'unconscious',
    source: ASLEEP,
    endsOn: ['takes-damage'],
  });
}

/** Wakes up who `fallAsleep` put to sleep; it is still prone. */
export function stopSleeping(combatant: Combatant): Combatant {
  return removeCondition(combatant, 'unconscious', ASLEEP);
}

/**
 * Lets time go by for a creature, out of a fight: the effects that had less
 * left are over. The rests do it for the hours they take.
 */
export function passTime<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  duration: Duration,
): void {
  const { round } = ctx.value.turn;
  if (!isOutside(ctx.value)) {
    throw new Error('In a fight, time goes by turn after turn');
  }
  const seconds = inSeconds(duration);
  combat.change(ctx, id, (value) => {
    if (value.effects.every(({ until }) => until === null)) return value;
    const left = elapseEffects(effectsInTime(value.effects, round), seconds);
    return withEffects(value, effectsInTurns(left, { id, round }));
  });
}

/** Refuses a rest to who cannot start one. */
function checkRest<C extends CombatState>(ctx: Context<C>, id: string): void {
  const { dead, hitPoints } = findCombatant(ctx.value, id);
  if (dead) ctx.refuse({ code: 'combat.dead', detail: { id } });
  if (!isOutside(ctx.value)) {
    ctx.refuse({ code: 'combat.no-rest', detail: { id, reason: 'fight' } });
  }
  if (hitPoints.current === 0) {
    ctx.refuse({ code: 'combat.no-rest', detail: { id, reason: 'downed' } });
  }
}

/** Throws a hit die, which Heroic Inspiration may throw again. */
async function rollHitDie<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  faces: number,
): Promise<number> {
  const { roller, decide } = combat;
  const roll = rollDice(`1d${faces}`, roller).total;
  const { resources } = findCombatant(ctx.value, id);
  if (resourceLeft(resources, HEROIC_INSPIRATION) < 1) return roll;
  const question = {
    creature: id,
    source: HEROIC_INSPIRATION,
    dice: [{ faces, roll }],
  };
  if ((await ask(decide, 'reroll', question, ctx.signal)) === null) return roll;
  valueOf(ctx, await combat.use(ctx, id, HEROIC_INSPIRATION));
  return rollDice(`1d${faces}`, roller).total;
}

/** Offers the hit dice one by one, as long as they give something back. */
async function spendHitDice<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
): Promise<SpentHitDie[]> {
  const spent: SpentHitDie[] = [];
  for (;;) {
    const combatant = findCombatant(ctx.value, id);
    const dice = hitDiceLeft(combatant.resources);
    if (combatant.dead || dice.length === 0 || lost(combatant) === 0) break;
    const question = {
      creature: id,
      source: HIT_DICE,
      options: dice.map(({ resource }) => resource),
      min: 1,
      max: 1,
    };
    const answer = await ask(combat.decide, 'choice', question, ctx.signal);
    if (!answer) break;
    const [resource] = answer;
    const { faces } = dice.find(
      (die) => die.resource === resource,
    ) as (typeof dice)[number];
    valueOf(ctx, await combat.use(ctx, id, resource));
    const roll = await rollHitDie(combat, ctx, id, faces);
    const { constitution } = combatant.creature.abilities;
    const healing = Math.max(1, roll + abilityModifier(constitution));
    const value = isRestless(combatant) ? Math.floor(healing / 2) : healing;
    const regained = await regain(combat, ctx, id, { label: resource, value });
    spent.push({ faces, roll, regained });
  }
  return spent;
}

/** Heals through the pipeline, for the effects to act; what it gave. */
async function regain<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  bonus: { label: string; value: number },
): Promise<number> {
  const current = () => findCombatant(ctx.value, id).hitPoints.current;
  const before = current();
  if (bonus.value > 0) {
    valueOf(ctx, await combat.heal(ctx, { target: id, bonuses: [bonus] }));
  }
  return current() - before;
}

/** What an hour of rest gives. */
async function shortBenefits<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
): Promise<SpentHitDie[]> {
  valueOf(ctx, await combat.happen(ctx, id, 'short-rest'));
  return spendHitDice(combat, ctx, id);
}

/**
 * An hour of rest, out of a fight, then its benefits: the effects that it ends,
 * the resources, and the hit dice. Each one is a `choice` among those left,
 * asked again after each roll. For a short rest that was interrupted, which
 * gives nothing, only `passTime`.
 */
export function shortRest<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
): Promise<Result<Rest>> {
  return combat.action(ctx, 'Short rest', async (child) => {
    checkRest(child, id);
    passTime(combat, child, id, HOUR);
    const dice = await shortBenefits(combat, child, id);
    return { hours: 1, finished: true, dice };
  });
}

/** What a long rest gives, once it is finished. */
async function longBenefits<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
): Promise<void> {
  combat.change(ctx, id, (value) => {
    const awake = removeCondition(stopSleeping(value), 'prone', ASLEEP);
    return { ...awake, hitPoints: { ...awake.hitPoints, temporary: 0 } };
  });
  const isSpoiled = isRestless(findCombatant(ctx.value, id));
  // First what ends with the rest, which may keep wounds or exhaustion.
  valueOf(ctx, await combat.happen(ctx, id, 'long-rest'));
  const combatant = findCombatant(ctx.value, id);
  if (combatant.dead) return;
  if (!isSpoiled) {
    const bonus = { label: 'long-rest', value: lost(combatant) };
    await regain(combat, ctx, id, bonus);
    if (combatant.exhaustion > 0) {
      combat.change(ctx, id, (value) => exhaust(value, -1));
    }
  }
  combat.apply(ctx, id, { id: REST_EFFECTS.rested, until: lasting(WAKING) });
}

/**
 * A long rest, out of a fight: 8 hours, or 4 for who does not sleep. It gives
 * back the hit points, the hit dice, the resources and a level of exhaustion;
 * the next one may start 16 hours later.
 *
 * `interruptedAfter` is how many hours went by before a fight, a spell or some
 * damage: it then gives what a short rest does, from one hour on. Another call
 * within the hour resumes it, for what was left and one hour more.
 */
export function longRest<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  { interruptedAfter }: { interruptedAfter?: number } = {},
): Promise<Result<Rest>> {
  const { rested, brokenRest } = REST_EFFECTS;
  return combat.action(ctx, 'Long rest', async (child) => {
    checkRest(child, id);
    const sleeper = findCombatant(child.value, id);
    const effect = (name: string) =>
      sleeper.effects.find((other) => other.id === name);
    if (effect(rested)) {
      child.refuse({
        code: 'combat.no-rest',
        detail: { id, reason: 'rested' },
      });
    }
    const whole = isSleepless(sleeper) ? TRANCE : LONG_REST;
    const length = Number(effect(brokenRest)?.data['hours'] ?? whole);
    const hours = interruptedAfter ?? length;
    if (interruptedAfter !== undefined && !(hours >= 0 && hours < length)) {
      throw new Error(
        `Invalid interruption of a rest of ${length} h: ${hours}`,
      );
    }
    combat.change(child, id, (value) => endEffect(value, brokenRest));
    if (hours > 0) passTime(combat, child, id, { amount: hours, unit: 'hour' });

    if (interruptedAfter === undefined) {
      await longBenefits(combat, child, id);
      return { hours, finished: true, dice: [] };
    }
    const dice = hours >= 1 ? await shortBenefits(combat, child, id) : [];
    combat.apply(child, id, {
      id: brokenRest,
      until: lasting(HOUR),
      data: { hours: length - hours + 1 },
    });
    return { hours, finished: false, dice };
  });
}
