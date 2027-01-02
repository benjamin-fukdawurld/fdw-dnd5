import {
  abilityBonus,
  jumpDistance,
  savingThrow,
  sizeGap,
  sizeOf,
  skillCheck,
  type JumpKind,
  type SheetTest,
  type Situation,
  type Skill,
} from '@fdw-dnd5/character';
import { d20Order, d20Pipeline } from '@fdw-dnd5/core';
import {
  ROUND,
  activeEffects,
  applyingEffects,
  ask,
  conditionsOf,
  createEffect,
  declineAll,
  effectSource,
  effectsInTime,
  effectsInTurns,
  endEffectsOn,
  eventsWithin,
  expireEffects,
  hasCondition,
  isIncapacitated,
  isMagical,
  modifiersOf,
  recoverResources,
  resourceLeft,
  spendResource,
  toTurns,
  type Condition,
  type Decide,
  type EffectInput,
  type EndingEvent,
  type Recovery,
  type Until,
} from '@fdw-dnd5/effects';
import {
  UNARMED_STRIKE,
  weaponDamage,
  weaponMastery,
  type Shield,
  type Weapon,
} from '@fdw-dnd5/equipment';
import {
  Pipeline,
  after,
  defineOrders,
  type Middleware,
} from '@fdw-kit/pipeline';
import { parseDice, rollDice, type Roller } from '@fdw-tgk/dice';
import {
  Turn,
  createCursor,
  leave,
  moveBefore,
  rejoin,
  playAgain,
  swap,
  type TurnCursor,
} from '@fdw-tgk/turn';
import {
  checkCount,
  findWeapon,
  freshBudget,
  movementLeft,
  statusOf,
} from './combatant.js';
import {
  CONCENTRATION,
  concentrationDefinition,
  concentrationOf,
  holdsNothing,
} from './concentration.js';
import {
  addCondition,
  applyEffect,
  currentSpeed,
  deniedBy,
  endEffect,
  formOf,
  isApart,
  isUnhindered,
  removeCondition,
  withEffects,
} from './conditions.js';
import {
  createDamage,
  createHealing,
  damagePipeline,
  healingPipeline,
} from './damage.js';
import {
  registerEffect,
  type EffectDefinition,
  type Traits,
} from './definitions.js';
import { hazardDefinitions } from './hazards.js';
import {
  KNOCKED_OUT,
  failDeathSave,
  isDying,
  passDeathSave,
  regainHitPoints,
  slay,
  stabilize,
  takeDamage,
  wakeUp,
  withMaximum,
} from './hit-points.js';
import {
  betterTest,
  escapeDifficulty,
  grappleOn,
  handsLeft,
  strikeDifficulty,
} from './maneuvers.js';
import {
  COMBAT_EFFECTS,
  applyMastery,
  nextRollDefinitions,
  withoutUsed,
} from './masteries.js';
import { canCarry, controllerOf, ridersOf } from './mounts.js';
import { movementCost, type MoveOptions } from './movement.js';
import { offerInspiration, pay } from './offers.js';
import { canSee } from './senses.js';
import {
  findCombatant,
  isOutside,
  nextRoundOf,
  untilNextTurn,
  valueOf,
  type Context,
  type Result,
} from './state.js';
import {
  ADJACENT,
  COMBAT_RULES,
  attackTest,
  combatTest,
  conditionsEffect,
  deathSaveTest,
  initiativeTest,
  weaponReach,
} from './tests.js';
import type {
  Aid,
  Aim,
  Attack,
  AttackRequest,
  BlastRequest,
  Blasted,
  CombatEvents,
  CombatRefusal,
  CombatState,
  CombatTest,
  Combatant,
  Cost,
  Damage,
  DamageRequest,
  Healing,
  HealingRequest,
  InfluenceSkill,
  ManeuverRequest,
  Movement,
  SaveRequest,
  SearchSkill,
  SkillRequest,
  Spendable,
  StudySkill,
  Threat,
  Witness,
} from './types.js';

/**
 * The steps of an attack: may it be made, does it hit, what does it do, what
 * does the mastery of the weapon add.
 */
export const attackOrder = defineOrders(['check', 'roll', 'damage', 'mastery']);

/** What the rules do in the phases of a turn, to place an effect around. */
export const startOrder = defineOrders(['refresh', 'saves', 'death-save']);
export const endOrder = defineOrders(['saves', 'expire']);

/** What an attack roll allows its target, before the damage. */
export const attackedOrder = defineOrders(['react']);

/** What may keep a creature from being a target. */
export const aimOrder = defineOrders(['ward']);

/** What may soften a fall, before it hurts. */
export const fallOrder = defineOrders(['react']);

/** What follows from damage already taken. */
export const hurtOrder = defineOrders(['react']);

const actionOrder = defineOrders(['action']);

const HIDE_DIFFICULTY = 15;
const FIRST_AID_DIFFICULTY = 10;
const INFLUENCE_DIFFICULTY = 15;
const UNSEAT_DIFFICULTY = 10;
const DIVE_DIFFICULTY = 15;
const JUMP_LANDING_DIFFICULTY = 10;
const SHOVE = 5;
const SLIP = 5;
const HOLDS: readonly Condition[] = ['grappled', 'restrained'];
const RUN_UP = 10;
const FALL = { feet: 10, maxDice: 20 };

const isOut = (combatant: Combatant) =>
  combatant.dead || isIncapacitated(combatant);

/** Cannot stay on a mount, nor carry anyone. */
const isLimp = (combatant: Combatant) =>
  combatant.dead || hasCondition(combatant, 'unconscious');

const isKnockedOut = (combatant: Combatant) =>
  conditionsOf(combatant).some(({ source }) => source === KNOCKED_OUT);

const isCharmedBy = (combatant: Combatant, id: string) =>
  conditionsOf(combatant).some(
    ({ condition, source }) => condition === 'charmed' && source === id,
  );

const hasEffect = ({ effects }: Combatant, id: string) =>
  effects.some((effect) => effect.id === id);

/**
 * The combatants once the fight is over: what they have left is counted in
 * seconds again, and the budget of a turn is forgotten.
 */
export function afterFight({
  combatants,
  turn: { round },
}: Pick<CombatState, 'combatants' | 'turn'>): Combatant[] {
  return Object.values(combatants).map((combatant) => ({
    ...combatant,
    effects: effectsInTime(combatant.effects, round),
    dodging: false,
    budget: freshBudget(),
  }));
}

/** Puts the controlled mounts right before their riders, with their count. */
function withMounts(
  cursor: TurnCursor,
  combatants: readonly Combatant[],
): TurnCursor {
  // Nobody plays yet: the first one may still move.
  let turn: TurnCursor = { ...cursor, current: null };
  for (const { creature, riding } of combatants) {
    if (riding?.controlled) turn = moveBefore(turn, riding.mount, creature.id);
  }
  return { ...turn, current: turn.order[0]?.id ?? null };
}

/**
 * Exchanges the initiatives of two creatures right after they are rolled, as
 * the Alert feat allows. Throws once a turn was played, and if one of them is
 * incapacitated. Whether the other one is willing is up to the game.
 */
export function swapInitiative<C extends CombatState>(
  state: C,
  id: string,
  ally: string,
): C {
  const { turn, combatants } = state;
  if (turn.round !== 1 || turn.current !== turn.order[0].id) {
    throw new Error('The fight has already started');
  }
  for (const who of [id, ally]) {
    if (isOut(findCombatant(state, who))) {
      throw new Error(`"${who}" is incapacitated`);
    }
  }
  const swapped = swap({ ...turn, current: null }, id, ally);
  return { ...state, turn: withMounts(swapped, Object.values(combatants)) };
}

/**
 * What a map does when a fight moves creatures against their will, and what it
 * knows. Without the optional ones, it is up to the game.
 */
export interface Placement<C extends CombatState> {
  /** Called for each `combat.pushed`, before a rider may fall off. */
  pushed(
    ctx: Context<C>,
    push: CombatEvents['combat.pushed'],
  ): void | Promise<void>;
  /** Called for each `combat.unseated`: the rider is still on the mount. */
  unseated(ctx: Context<C>, fall: { id: string; mount: string }): void;
  /** Between two creatures, in feet. */
  distance?(state: Readonly<C>, a: string, b: string): number;
  /** Whether a creature sees another one, everything counted. */
  sees?(state: Readonly<C>, seer: string, id: string): boolean;
  /** Whether a creature is in dim light or darkness. */
  isShaded?(state: Readonly<C>, id: string): boolean;
  /** Makes room for a creature whose size has changed; whether there is. */
  resized?(ctx: Context<C>, id: string): boolean;
  /** A creature no longer concentrates: what it held on the map ends. */
  released?(ctx: Context<C>, id: string): void;
}

/** Whether an attack takes both hands: not that of a lance on a mount. */
function isInBothHands(
  { riding }: Combatant,
  { properties }: Weapon,
  twoHands = false,
): boolean {
  return (
    twoHands ||
    (properties.includes('two-handed') &&
      !(riding && properties.includes('mounted')))
  );
}

/** What an effect does once a turn, it may do again. */
function renewed(combatant: Combatant): Combatant {
  const { effects } = combatant;
  if (!effects.some(({ data }) => data['used'] === true)) return combatant;
  return withEffects(
    combatant,
    effects.map((effect) =>
      effect.data['used'] === true
        ? { ...effect, data: { ...effect.data, used: false } }
        : effect,
    ),
  );
}

/** Takes the first of these weapons out of the hands. */
function release(wielded: readonly string[], weapon: string): string[] {
  const index = wielded.indexOf(weapon);
  return wielded.filter((_, other) => other !== index);
}

/**
 * The rules of a fight. The pipelines are where the effects of the game go;
 * the methods are the actions, to be called from a middleware on the state,
 * most often one of `turn.actions`. They share its transaction: an action
 * refused changes nothing, and the game may try another one.
 *
 * `C` is the state of the game, which may add fields to that of the fight.
 */
export class Combat<C extends CombatState = CombatState> {
  readonly turn = new Turn<CombatEvents, C, CombatRefusal>();
  readonly pipelines: {
    /** Every d20 test, initiative and death saving throws included. */
    readonly test: Pipeline<CombatTest, CombatRefusal>;
    readonly damage: Pipeline<Damage, CombatRefusal>;
    readonly healing: Pipeline<Healing, CombatRefusal>;
    /** On the whole state, after the damage in `pending.damage` was taken. */
    readonly hurt: Pipeline<C, CombatRefusal>;
    /**
     * On the whole state, once an attack is rolled, with a weapon or a spell:
     * the roll is in `pending.test`, and may still change.
     */
    readonly attacked: Pipeline<C, CombatRefusal>;
    /** On the whole state; the attack is in `pending.attack`. */
    readonly attack: Pipeline<C, CombatRefusal>;
    /** On the whole state, before a roll: who is aimed at, `pending.aim`. */
    readonly aim: Pipeline<C, CombatRefusal>;
    /** On the whole state, before a fall hurts: `pending.fall`. */
    readonly fall: Pipeline<C, CombatRefusal>;
  };

  /** How the players answer; without it, nothing optional is used. */
  readonly decide: Decide;
  /** The map of the fight, if there is one: it moves who is pushed. */
  placement: Placement<C> | null = null;
  private readonly registered = new Map<string, EffectDefinition<C>>();
  /** The effects that act on the tests of the others. */
  private readonly witnessing = new Set<string>();
  /** The effects that act on who aims at their bearer. */
  private readonly warding = new Set<string>();

  constructor(
    readonly roller: Roller,
    {
      decide = declineAll,
      traits = {},
    }: { decide?: Decide; traits?: Traits } = {},
  ) {
    this.decide = decide;
    const test = d20Pipeline<CombatTest, CombatRefusal>(roller);
    test.use(conditionsEffect());
    test.use({
      label: 'Heroic Inspiration',
      source: COMBAT_RULES,
      order: after(d20Order.roll),
      middleware: async (ctx) => {
        const dice = ctx.value.rolls.map((roll) => ({ faces: 20, roll }));
        const index = await offerInspiration(
          ctx,
          ctx.value.roller,
          dice,
          decide,
        );
        if (index !== null) {
          const { total } = rollDice('1d20', roller);
          ctx.update((draft) => {
            draft.rolls[index] = total;
          });
        }
        await ctx.next();
      },
    });
    this.pipelines = {
      test,
      damage: damagePipeline(roller, decide),
      healing: healingPipeline(roller),
      hurt: new Pipeline<C, CombatRefusal>(),
      attacked: new Pipeline<C, CombatRefusal>(),
      attack: new Pipeline<C, CombatRefusal>(),
      aim: new Pipeline<C, CombatRefusal>(),
      fall: new Pipeline<C, CombatRefusal>(),
    };
    this.registerAttack();
    for (const known of [
      ...nextRollDefinitions<C>(),
      ...hazardDefinitions<C>(),
      concentrationDefinition<C>(),
    ]) {
      this.register(known);
    }
    this.registerTurn();
    for (const [id, { definition }] of Object.entries(traits)) {
      // It only knows the state of a fight, which that of the game extends.
      if (definition) {
        this.register({ ...definition, id } as EffectDefinition<C>);
      }
    }
  }

  /** Makes the effects of a name act, whoever bears them. */
  register(definition: EffectDefinition<C>): this {
    if (this.registered.has(definition.id)) {
      throw new Error(`"${definition.id}" is already registered`);
    }
    this.registered.set(definition.id, definition);
    if (definition.onWitnessed) this.witnessing.add(definition.id);
    if (definition.onAimed) this.warding.add(definition.id);
    registerEffect(this, definition);
    return this;
  }

  /** Forgets a definition; the effects of its name do nothing any more. */
  unregister(id: string): void {
    this.registered.delete(id);
    this.witnessing.delete(id);
    this.warding.delete(id);
    this.removeBySource(effectSource(id));
  }

  /** Removes what a source registered, in the pipelines and the turn. */
  removeBySource(source: unknown): number {
    return [...Object.values(this.pipelines), this.turn].reduce(
      (removed, one) => removed + one.removeBySource(source),
      0,
    );
  }

  /**
   * Rolls initiative and gives the state of a new fight, with the tests, by
   * descending initiative. Ties go to the higher dexterity, then to the order
   * given. `situations` are by id: a surprised creature has disadvantage.
   * A controlled mount goes right before its rider, with its initiative. What
   * the effects have left is counted in turns from there.
   */
  async begin(
    combatants: readonly Combatant[],
    situations: Readonly<Record<string, Situation>> = {},
  ): Promise<{ state: CombatState; initiative: CombatTest[] }> {
    const ids = combatants.map(({ creature }) => creature.id);
    const ready: Record<string, Combatant> = {};
    const rolled: { test: CombatTest; dexterity: number; total: number }[] = [];
    for (const combatant of combatants) {
      const { id, abilities } = combatant.creature;
      const result = await this.pipelines.test.run(
        initiativeTest(combatant, situations[id]),
      );
      const total =
        result.status === 'success' ? result.value.result?.total : null;
      if (result.status === 'failure' || typeof total !== 'number') {
        throw new Error(`"${id}" has no initiative`);
      }
      const paid = result.value.spent.reduce(pay, combatant);
      ready[id] = {
        ...paid,
        resources: recoverResources(paid.resources, 'initiative', this.roller),
        effects: paid.effects.flatMap((effect) => {
          const { source } = effect;
          const anchor = source !== null && ids.includes(source) ? source : id;
          return effectsInTurns([effect], { id: anchor, round: 1 });
        }),
      };
      rolled.push({
        test: result.value,
        dexterity: abilities.dexterity,
        total,
      });
    }
    rolled.sort((a, b) => b.total - a.total || b.dexterity - a.dexterity);

    // Checks that nobody is there twice.
    const turn = createCursor(
      rolled.map(({ test, total }) => ({
        id: test.creature,
        initiative: total,
      })),
    );
    for (const { riding } of combatants) {
      if (riding) findCombatant({ combatants: ready }, riding.mount);
    }

    return {
      state: {
        turn: withMounts(turn, combatants),
        events: [],
        combatants: ready,
        pending: {
          attack: null,
          test: null,
          damage: null,
          healing: null,
          casting: null,
          aim: null,
          fall: null,
        },
      },
      initiative: rolled.map(({ test }) => test),
    };
  }

  /**
   * Does out of a fight what the actions do in one: drink a potion, catch a
   * disease, rest. Nobody has a turn, so that nothing is paid. Gives the
   * combatants back with their effects in seconds, as `afterFight`, and what
   * was recorded. What goes on round by round, as a fire, needs the turns of
   * `begin`.
   */
  async outside<T>(
    combatants: readonly Combatant[],
    fn: (ctx: Context<C>) => Promise<T>,
  ): Promise<
    Result<{ combatants: Combatant[]; events: C['events']; value: T }>
  > {
    const cursor = createCursor(
      combatants.map(({ creature: { id } }) => ({ id, initiative: 0 })),
    );
    const state: CombatState = {
      turn: { ...cursor, current: null, round: 0 },
      events: [],
      combatants: Object.fromEntries(
        combatants.map((combatant) => [
          combatant.creature.id,
          {
            ...combatant,
            effects: effectsInTurns(combatant.effects, {
              id: combatant.creature.id,
              round: 0,
            }),
          },
        ]),
      ),
      pending: {
        attack: null,
        test: null,
        damage: null,
        healing: null,
        casting: null,
        aim: null,
        fall: null,
      },
    };
    const pipeline = new Pipeline<C, CombatRefusal>();
    let value: T | undefined;
    pipeline.use({
      label: 'Outside',
      source: COMBAT_RULES,
      order: actionOrder.action,
      middleware: async (ctx) => {
        value = await fn(ctx);
      },
    });
    // The map is that of a fight.
    const { placement } = this;
    this.placement = null;
    try {
      const run = (await pipeline.run(state as C)) as Result<C>;
      if (run.status === 'failure') return run;
      const { events } = run.value;
      return {
        ...run,
        value: {
          combatants: afterFight(run.value),
          events,
          value: value as T,
        },
      };
    } finally {
      this.placement = placement;
    }
  }

  /**
   * Changes a combatant with one of the functions on combatants, and records
   * what follows: it falls, dies and leaves the turns, or comes back in them;
   * it lets go of whom it grapples, and no longer rides nor carries anyone.
   */
  change(
    ctx: Context<C>,
    id: string,
    fn: (combatant: Combatant) => Combatant,
  ): void {
    const old = findCombatant(ctx.value, id);
    const changed = withMaximum(old, fn(old));
    if (changed === old) return;
    ctx.update((draft) => {
      const state = draft as CombatState;
      // Field by field, for the journal to say only what changed.
      Object.assign(state.combatants[id], changed);
      if (old.dead && !changed.dead) {
        const { current } = state.turn;
        state.turn = rejoin(state.turn, id);
        // Out of a fight, still nobody plays.
        if (isOutside(state)) state.turn.current = current;
        state.events.push({ name: 'combat.revived', data: { id } });
      } else if (changed.dead && !old.dead) {
        state.turn = leave(state.turn, id);
        state.events.push({ name: 'combat.died', data: { id } });
      } else if (changed.hitPoints.current === 0 && old.hitPoints.current > 0) {
        state.events.push({ name: 'combat.downed', data: { id } });
      } else if (isKnockedOut(changed) && !isKnockedOut(old)) {
        state.events.push({ name: 'combat.knocked-out', data: { id } });
      }
    });
    if (isOut(changed) && !isOut(old)) {
      for (const other of Object.keys(ctx.value.combatants)) {
        this.free(ctx, other, id);
      }
      this.endOn(ctx, id, 'incapacitated');
    }
    this.loosen(ctx, id, old);
    if (sizeOf(formOf(changed)) !== sizeOf(formOf(old))) this.refit(ctx, id);
    if (isLimp(changed) && !isLimp(old)) {
      for (const rider of [id, ...ridersOf(ctx.value, id)]) {
        this.throwOff(ctx, rider);
      }
    }
    this.follow(ctx, id, old);
  }

  /** Puts what the effects that have just ended leave behind them. */
  private follow(ctx: Context<C>, id: string, old: Combatant): void {
    for (const { id: name, source, leaves } of old.effects) {
      const combatant = findCombatant(ctx.value, id);
      if (!leaves || combatant.dead || hasEffect(combatant, name)) continue;
      const until: Until = isOutside(ctx.value)
        ? { seconds: ROUND }
        : { id, round: nextRoundOf(ctx.value, id), phase: 'end' };
      this.apply(ctx, id, { ...leaves, source, until });
    }
  }

  /**
   * Kills a creature at once, without any damage, unless one of its effects
   * `outlives` it. Whether it died.
   */
  kill(ctx: Context<C>, id: string): boolean {
    const { dead, effects } = findCombatant(ctx.value, id);
    if (dead) return false;
    const ward = activeEffects(effects).find(
      ({ modifiers }) => modifiers.outlives,
    );
    this.change(ctx, id, (value) =>
      ward ? endEffect(value, ward.id, ward.source) : slay(value),
    );
    return ward === undefined;
  }

  /** Gives who plays another turn right after this one, before the others. */
  playAgain(ctx: Context<C>): void {
    ctx.update((draft) => {
      const state = draft as CombatState;
      state.turn = playAgain(state.turn);
    });
  }

  /** Runs a d20 test, such as a saving throw made with `combatTest`. */
  test(ctx: Context<C>, test: CombatTest): Promise<Result<CombatTest>> {
    const witnesses = this.witnessesOf(ctx.value, test);
    return this.resolve(ctx, 'test', { ...test, witnesses }, async (child) => {
      const run = await child.run(
        this.pipelines.test,
        ({ pending }) => pending.test as CombatTest,
      );
      if (run.status === 'success') {
        this.settle(child, run.value);
        this.useUp(child, run.value);
      }
      return run;
    });
  }

  /**
   * Rolls an attack, then lets its target react to it: what is given back may
   * no longer hit. `attack` does it; for the attack of a spell or of the game.
   */
  strike(ctx: Context<C>, test: CombatTest): Promise<Result<CombatTest>> {
    return this.action(ctx, 'Strike', async (child) => {
      const { creature, target } = test;
      if (!target) throw new Error('An attack needs a target');
      const isLost = await this.isWarded(child, creature, target.id);
      const rolled = valueOf(
        child,
        await this.test(
          child,
          isLost ? { ...test, automatic: 'failure' } : test,
        ),
      );
      if (creature !== target.id) this.endOn(child, creature, 'affects');
      const run = await this.resolve(
        child,
        'test',
        rolled,
        async (inner): Promise<Result<CombatTest>> => {
          const done = (await inner.run(
            this.pipelines.attacked,
            (value) => value,
          )) as Result<C>;
          if (done.status === 'failure') return done;
          return { ...done, value: done.value.pending.test as CombatTest };
        },
      );
      return valueOf(child, run);
    });
  }

  /**
   * Whether something keeps a creature from aiming at another one: what it
   * does there is then lost. `strike` asks it by itself; for what harms without
   * an attack roll.
   */
  async isWarded(
    ctx: Context<C>,
    by: string,
    target: string,
  ): Promise<boolean> {
    const { effects } = findCombatant(ctx.value, target);
    if (by === target || !effects.some(({ id }) => this.warding.has(id))) {
      return false;
    }
    const aim = { by, target, lost: false };
    const run = await this.resolve(
      ctx,
      'aim',
      aim,
      async (child): Promise<Result<Aim>> => {
        const done = (await child.run(
          this.pipelines.aim,
          (value) => value,
        )) as Result<C>;
        if (done.status === 'failure') return done;
        return { ...done, value: done.value.pending.aim as Aim };
      },
    );
    return valueOf(ctx, run).lost;
  }

  /** Makes a creature roll a saving throw. */
  save(
    ctx: Context<C>,
    id: string,
    { ability, difficulty, against, situation, spell }: SaveRequest,
  ): Promise<Result<CombatTest>> {
    const combatant = findCombatant(ctx.value, id);
    const test = savingThrow(combatant.creature, ability, {
      ...situation,
      difficulty,
    });
    return this.test(ctx, {
      ...combatTest(combatant, test, null, against),
      ...(spell && { spell }),
    });
  }

  /** Rolls damage and applies it to its target. */
  damage(
    ctx: Context<C>,
    { target, knockOut = false, ...request }: DamageRequest,
  ): Promise<Result<Damage>> {
    const { attacker = null } = request;
    const { combatants } = ctx.value;
    // Not everything that deals damage takes part: a trap does not.
    const dealer =
      attacker !== null && Object.hasOwn(combatants, attacker)
        ? combatants[attacker]
        : null;
    const damage = {
      ...createDamage(findCombatant(ctx.value, target), request, dealer),
      shaded: this.isShaded(ctx.value, target),
    };
    return this.resolve(ctx, 'damage', damage, async (child) => {
      const run = await child.run(
        this.pipelines.damage,
        ({ pending }) => pending.damage as Damage,
      );
      if (run.status === 'failure') return run;
      this.settle(child, run.value);
      const { result, critical, survives: survive } = run.value;
      if (!result) throw new Error('The damage was not resolved');
      if (result.total > 0 && !findCombatant(child.value, target).dead) {
        this.record(child, {
          name: 'combat.damaged',
          data: { id: target, amount: result.total },
        });
        this.change(child, target, (combatant) =>
          takeDamage(combatant, result.total, { critical, knockOut, survive }),
        );
        this.endOn(child, target, 'takes-damage');
        if (dealer) {
          const { id } = dealer.creature;
          this.endOn(child, id, 'deals-damage');
          if (id !== target) this.endOn(child, id, 'affects');
        }
        valueOf(child, await child.run(this.pipelines.hurt, (value) => value));
      }
      return run;
    });
  }

  /**
   * Hurts several creatures at once, as a breath or an explosion: one roll of
   * the damage, and a saving throw for each of them. The dead are left out. In
   * place of an attack, see `spendAttack`.
   */
  blast(
    ctx: Context<C>,
    { attacker = null, targets, save, half = true, parts }: BlastRequest,
  ): Promise<Result<Blasted[]>> {
    return this.action(ctx, 'Blast', async (child) => {
      const thrown = parts.map(({ dice, ...part }) => {
        const read = typeof dice === 'string' ? parseDice(dice) : dice;
        return {
          ...part,
          dice: read,
          rolls: rollDice(read, this.roller).rolls,
        };
      });
      const done: Blasted[] = [];
      for (const { id, situation } of targets) {
        const victim = findCombatant(child.value, id);
        if (victim.dead) continue;
        const made = valueOf(
          child,
          await this.save(child, id, { ...save, situation }),
        );
        const saved = made.result?.success === true;
        const damage =
          saved && !half
            ? null
            : valueOf(
                child,
                await this.damage(child, {
                  target: id,
                  attacker,
                  halved: saved ? ['save'] : [],
                  ...(save.spell && { spell: { ...save.spell, hit: false } }),
                  parts: thrown,
                }),
              );
        done.push({ id, save: made, damage });
      }
      return done;
    });
  }

  /** Rolls healing and applies it to its target; the dead stay so. */
  heal(ctx: Context<C>, request: HealingRequest): Promise<Result<Healing>> {
    const { target } = request;
    return this.resolve(
      ctx,
      'healing',
      createHealing(findCombatant(ctx.value, target), request),
      async (child) => {
        const run = await child.run(
          this.pipelines.healing,
          ({ pending }) => pending.healing as Healing,
        );
        if (run.status === 'failure') return run;
        this.settle(child, run.value);
        const { total } = run.value;
        if (total === null) throw new Error('The healing was not resolved');
        this.regain(child, target, total);
        return run;
      },
    );
  }

  /** Attacks with a weapon, and applies the damage if it hits. */
  attack(ctx: Context<C>, request: AttackRequest): Promise<Result<Attack>> {
    const { attacker, weapon: id, target, distance } = request;
    checkCount('distance', distance);
    findCombatant(ctx.value, target);
    const striker = findCombatant(ctx.value, attacker);
    const weapon = findWeapon(striker, id);
    const attack: Attack = {
      request,
      thrown:
        weapon.properties.includes('thrown') &&
        (weapon.ranged || distance > weaponReach(weapon)),
      mastery:
        request.mastery === false ? null : weaponMastery(striker.gear, weapon),
      test: null,
      damage: null,
    };
    return this.resolve(ctx, 'attack', attack, async (child) => {
      const run = (await child.run(
        this.pipelines.attack,
        (value) => value,
      )) as Result<C>;
      if (run.status === 'failure') return run;
      return { ...run, value: run.value.pending.attack as Attack };
    });
  }

  /**
   * Puts an effect on a combatant. An end in seconds is counted in turns, from
   * this one.
   */
  apply(ctx: Context<C>, id: string, input: EffectInput): void {
    const effect = createEffect(input);
    const { turn, combatants } = ctx.value;
    const { current, round } = turn;
    const until =
      effect.until && toTurns(effect.until, { id: current ?? id, round });
    const { source } = effect;
    const from =
      source !== null && Object.hasOwn(combatants, source)
        ? statusOf(combatants[source]).type
        : null;
    const warded = modifiersOf(
      findCombatant(ctx.value, id).effects,
      'wardsFrom',
    )
      .filter(({ types }) => from !== null && types.includes(from))
      .flatMap((ward) => ward.conditions);
    const conditions = effect.conditions.filter(
      (condition) => !warded.includes(condition),
    );
    this.change(ctx, id, (value) =>
      applyEffect(value, { ...effect, until, conditions }),
    );
  }

  /**
   * Puts an effect that may change the size of a creature. Refused without the
   * room for it, on a map.
   */
  resize(ctx: Context<C>, id: string, input: EffectInput): Promise<Result<C>> {
    return this.act(ctx, 'Resize', async (child) => {
      const size = () => sizeOf(formOf(findCombatant(child.value, id)));
      const before = size();
      this.apply(child, id, input);
      if (size() !== before && this.placement?.resized?.(child, id) === false) {
        child.refuse({ code: 'combat.no-room', detail: { id } });
      }
    });
  }

  /** Between two creatures, in feet; `null` when no map says it. */
  distance(state: Readonly<C>, a: string, b: string): number | null {
    if (a === b) return 0;
    return this.placement?.distance?.(state, a, b) ?? null;
  }

  /** Whether a creature sees another one; `null` when no map says it. */
  sees(state: Readonly<C>, seer: string, id: string): boolean | null {
    return this.placement?.sees?.(state, seer, id) ?? null;
  }

  /** Whether a creature is in dim light or darkness, by the map or the game. */
  isShaded(state: Readonly<C>, id: string): boolean {
    return (
      this.placement?.isShaded?.(state, id) ?? findCombatant(state, id).shaded
    );
  }

  /** Ends what an event ends on a combatant: a rest, an attack made… */
  endOn(ctx: Context<C>, id: string, event: EndingEvent): void {
    this.change(ctx, id, (value) =>
      withEffects(value, endEffectsOn(value.effects, event)),
    );
  }

  /**
   * Tells a combatant of an event: a rest, the dawn, or what the game adds.
   * Its effects do what they do then (`onEvent`), those that the event ends
   * are over, and the resources come back. A long rest is a short one too.
   */
  happen(ctx: Context<C>, id: string, event: EndingEvent): Promise<Result<C>> {
    return this.act(ctx, `Event: ${event}`, async (child) => {
      for (const name of eventsWithin(event)) {
        for (const { id: effect, bySource, onEvent } of [
          ...this.registered.values(),
        ]) {
          const hook = onEvent?.[name];
          if (!hook) continue;
          const { dead, effects } = findCombatant(child.value, id);
          if (dead) return;
          const named = activeEffects(effects).filter(
            (other) => other.id === effect,
          );
          for (const one of applyingEffects(named, { bySource })) {
            await hook(child, one, this, id);
          }
        }
      }
      this.endOn(child, id, event);
      this.recover(child, id, event);
    });
  }

  /** Uses up a resource; refused when there is not enough of it. */
  use(
    ctx: Context<C>,
    id: string,
    resource: string,
    amount = 1,
  ): Promise<Result<C>> {
    return this.act(ctx, `Use: ${resource}`, async (child) => {
      const { resources } = findCombatant(child.value, id);
      const left = resourceLeft(resources, resource);
      if (left < amount) {
        child.refuse({
          code: 'combat.no-resource',
          detail: { resource, left },
        });
      }
      const spent = spendResource(resources, resource, amount);
      this.change(child, id, (value) => ({ ...value, resources: spent }));
    });
  }

  /** Gives back the resources that an event does. */
  recover(ctx: Context<C>, id: string, event: Recovery['on']): void {
    this.change(ctx, id, (value) => {
      const resources = recoverResources(value.resources, event, this.roller);
      return resources === value.resources ? value : { ...value, resources };
    });
  }

  /**
   * Offers a reaction to a creature that can use one, and uses it; whether it
   * did. In the pipeline of a roll, `reactInRoll` does the same.
   */
  async react(
    ctx: Context<C>,
    id: string,
    source: string,
    target?: string,
  ): Promise<boolean> {
    if (!statusOf(findCombatant(ctx.value, id)).reaction) return false;
    const question = { creature: id, source, ...(target && { target }) };
    if (!(await ask(this.decide, 'reaction', question, ctx.signal))) {
      return false;
    }
    this.pay(ctx, id, 'reaction');
    return true;
  }

  /**
   * Uses an action, a bonus action or a reaction, for what the game does
   * itself: a spell, a feature…
   */
  spend(ctx: Context<C>, id: string, cost: Cost): Promise<Result<C>> {
    return this.act(ctx, 'Spend', async (child) => {
      this.pay(child, id, cost);
    });
  }

  /**
   * The Magic action, for a spell or for what a feature or an item does with
   * it. `Magic.cast`, of `@fdw-dnd5/magic`, takes it.
   */
  magic(ctx: Context<C>, id: string): Promise<Result<C>> {
    return this.act(ctx, 'Magic', async (child) => {
      const denied = deniedBy(findCombatant(child.value, id), 'magic');
      if (denied !== null) this.prevent(child, denied);
      this.pay(child, id, 'action');
      this.edit(child, id, ({ budget }) => {
        budget.followUp = 'magic';
      });
    });
  }

  /**
   * Uses one of the attacks of the Attack action, for what takes its place: the
   * breath of a dragonborn…
   */
  spendAttack(
    ctx: Context<C>,
    id: string,
    cost: Cost = 'action',
  ): Promise<Result<C>> {
    return this.act(ctx, 'Spend an attack', async (child) => {
      this.payAttack(child, id, cost);
    });
  }

  /** The Dash action: the speed once more. */
  dash(ctx: Context<C>, id: string, cost: Cost = 'action'): Promise<Result<C>> {
    return this.act(ctx, 'Dash', async (child) => {
      this.pay(child, id, cost, { mount: true });
      this.edit(child, id, ({ budget }) => {
        budget.dashes += 1;
      });
    });
  }

  /** The Dodge action, until the start of its next turn. */
  dodge(
    ctx: Context<C>,
    id: string,
    cost: Cost = 'action',
  ): Promise<Result<C>> {
    return this.act(ctx, 'Dodge', async (child) => {
      this.pay(child, id, cost, { mount: true });
      this.edit(child, id, (combatant) => {
        combatant.dodging = true;
      });
    });
  }

  /**
   * Uses movement, in feet, with the speed of the `movement`. Each foot costs
   * one more in a difficult terrain, when crawling because prone, when climbing
   * or swimming without the speed for it, and when `dragging` a creature it
   * grapples, which the game moves along, unless it is tiny or two sizes
   * smaller.
   */
  move(
    ctx: Context<C>,
    id: string,
    feet: number,
    options: MoveOptions = {},
  ): Promise<Result<C>> {
    checkCount('movement', feet);
    return this.act(ctx, 'Move', async (child) => {
      const mover = findCombatant(child.value, id);
      const { movement = 'walk', dragging } = options;
      this.checkOnFoot(child, mover);
      if (movement !== 'walk') this.checkUpright(child, mover);
      const { needed, speed } = movementCost(child.value, id, feet, options);
      if (speed !== movement && (movement === 'fly' || movement === 'burrow')) {
        child.refuse({ code: 'combat.no-speed', detail: { movement } });
      }
      if (dragging !== undefined && !grappleOn(child.value, dragging, id)) {
        child.refuse({
          code: 'combat.not-grappled',
          detail: { id: dragging },
        });
      }
      this.walk(child, id, needed, speed);
    });
  }

  /**
   * Jumps, for as many feet of movement. `running` after a run-up of 10 feet,
   * without which it goes half as far. A long jump that ends in a `difficult`
   * terrain asks for the check given back, or the creature falls prone.
   */
  jump(
    ctx: Context<C>,
    id: string,
    {
      kind,
      feet,
      running = false,
      difficult = false,
      situation,
    }: {
      kind: JumpKind;
      feet: number;
      running?: boolean;
      difficult?: boolean;
      situation?: Situation;
    },
  ): Promise<Result<CombatTest | null>> {
    checkCount('jump', feet);
    return this.action(ctx, 'Jump', async (child) => {
      const jumper = findCombatant(child.value, id);
      this.checkOnFoot(child, jumper);
      this.checkUpright(child, jumper);
      const { effects, budget } = jumper;
      const own = jumpDistance(jumper.creature, kind, {
        running: running && budget.moved >= RUN_UP,
      });
      const leap = budget.leapt ? undefined : modifiersOf(effects, 'leaps')[0];
      const max = Math.max(own, leap?.feet ?? 0);
      if (feet > max) {
        child.refuse({ code: 'combat.too-far', detail: { feet, max } });
      }
      if (leap && feet <= leap.feet && feet > leap.cost) {
        this.walk(child, id, leap.cost);
        this.edit(child, id, (combatant) => {
          combatant.budget.leapt = true;
        });
      } else this.walk(child, id, feet);
      if (kind === 'high' || !difficult) return null;
      const landing = await this.roll(
        child,
        jumper,
        skillCheck(jumper.creature, 'acrobatics', {
          difficulty: JUMP_LANDING_DIFFICULTY,
          ...situation,
        }),
      );
      if (!landing.result?.success) await this.knockProne(child, id);
      return landing;
    });
  }

  /**
   * Makes a creature fall from a height, in feet: 1d6 for each 10 feet, then
   * prone if it is hurt. Into a `liquid`, its reaction may halve the damage.
   * Gives the damage, `null` from too low to hurt.
   */
  fall(
    ctx: Context<C>,
    id: string,
    feet: number,
    {
      liquid = false,
      situation,
    }: { liquid?: boolean; situation?: Situation } = {},
  ): Promise<Result<Damage | null>> {
    checkCount('fall', feet);
    return this.action(ctx, 'Fall', async (child) => {
      const dice = Math.min(FALL.maxDice, Math.floor(feet / FALL.feet));
      const { creature, dead } = findCombatant(child.value, id);
      if (dice === 0 || dead) return null;
      valueOf(
        child,
        await this.resolve(
          child,
          'fall',
          { id, feet },
          (inner) =>
            inner.run(this.pipelines.fall, (value) => value) as Promise<
              Result<C>
            >,
        ),
      );
      const { effects } = findCombatant(child.value, id);
      if (modifiersOf(effects, 'floats').some(Boolean)) {
        this.change(child, id, (value) =>
          withEffects(
            value,
            effects.filter(({ modifiers }) => !modifiers.floats),
          ),
        );
        return null;
      }
      const halved: string[] = [];
      if (liquid && (await this.react(child, id, 'dive'))) {
        const [athletics, acrobatics] = (
          ['athletics', 'acrobatics'] as const
        ).map((skill) =>
          skillCheck(creature, skill, {
            difficulty: DIVE_DIFFICULTY,
            ...situation,
          }),
        );
        const { result } = await this.roll(
          child,
          findCombatant(child.value, id),
          betterTest(athletics, acrobatics),
        );
        if (result?.success) halved.push('dive');
      }
      const damage = valueOf(
        child,
        await this.damage(child, {
          target: id,
          halved,
          parts: [{ dice: `${dice}d6`, type: 'bludgeoning' }],
        }),
      );
      if (damage.result?.total) await this.knockProne(child, id);
      return damage;
    });
  }

  /**
   * Makes a creature fall prone. If it was riding or carrying someone, the
   * rider must stay on the mount: see `unseat`.
   */
  async knockProne(
    ctx: Context<C>,
    id: string,
    source: string | null = null,
  ): Promise<void> {
    const was = findCombatant(ctx.value, id);
    if (was.dead) return;
    this.change(ctx, id, (value) =>
      addCondition(value, { condition: 'prone', source }),
    );
    const isProne = hasCondition(findCombatant(ctx.value, id), 'prone');
    if (isProne && !hasCondition(was, 'prone')) await this.jolt(ctx, id);
  }

  /**
   * Pushes a creature away from another one, or from a point of the map, or
   * pulls it closer: `combat.pushed` tells the game to move it. A rider is
   * pushed off its mount; those of a mount must stay on it.
   */
  async push(
    ctx: Context<C>,
    id: string,
    by: string | { x: number; y: number },
    feet: number,
    { pull = false }: { pull?: boolean } = {},
  ): Promise<void> {
    checkCount('push', feet);
    const push = { id, by, feet, ...(pull && { pull }) };
    this.record(ctx, { name: 'combat.pushed', data: push });
    this.throwOff(ctx, id);
    await this.placement?.pushed(ctx, push);
    await this.jolt(ctx, id);
  }

  /**
   * Gets on a creature next to it, for half of the speed. A `controlled` mount,
   * trained for it, takes the initiative of its rider, on whose turn it moves,
   * and may act at once. Whether it is willing is up to the game.
   */
  mount(
    ctx: Context<C>,
    id: string,
    mount: string,
    { controlled = true }: { controlled?: boolean } = {},
  ): Promise<Result<C>> {
    return this.act(ctx, 'Mount', async (child) => {
      const rider = findCombatant(child.value, id);
      findCombatant(child.value, mount);
      this.checkTurn(child, id);
      this.checkOnFoot(child, rider);
      this.checkUpright(child, rider);
      if (!canCarry(child.value, mount, id)) {
        child.refuse({ code: 'combat.no-mount', detail: { id: mount } });
      }
      this.walk(child, id, this.halfSpeed(child, rider));
      this.edit(child, id, (combatant) => {
        combatant.riding = { mount, controlled };
      });
      if (!controlled) return;
      child.update((draft) => {
        const state = draft as CombatState;
        state.turn = moveBefore(state.turn, mount, id);
        const { budget } = state.combatants[mount];
        const { reaction } = budget;
        Object.assign(budget, { ...freshBudget(), reaction });
      });
    });
  }

  /** Gets off its mount, for half of the speed. */
  dismount(ctx: Context<C>, id: string): Promise<Result<C>> {
    return this.act(ctx, 'Dismount', async (child) => {
      const rider = findCombatant(child.value, id);
      if (!rider.riding) {
        child.refuse({ code: 'combat.not-mounted', detail: { id } });
      }
      this.walk(child, id, this.halfSpeed(child, rider));
      this.edit(child, id, (combatant) => {
        combatant.riding = null;
      });
    });
  }

  /**
   * To be called when something moves a mount against its will: its rider falls
   * off, prone, if the saving throw given back fails. `push` and `knockProne`
   * already do it.
   */
  unseat(
    ctx: Context<C>,
    id: string,
    situation?: Situation,
  ): Promise<Result<CombatTest>> {
    return this.action(ctx, 'Unseat', async (child) => {
      const rider = findCombatant(child.value, id);
      if (!rider.riding) {
        child.refuse({ code: 'combat.not-mounted', detail: { id } });
      }
      const save = await this.roll(
        child,
        rider,
        savingThrow(rider.creature, 'dexterity', {
          difficulty: UNSEAT_DIFFICULTY,
          ...situation,
        }),
      );
      if (!save.result?.success) {
        this.throwOff(child, id);
        await this.knockProne(child, id);
      }
      return save;
    });
  }

  /** Stands up from prone, for half of the speed. */
  standUp(ctx: Context<C>, id: string): Promise<Result<C>> {
    return this.act(ctx, 'Stand up', async (child) => {
      const combatant = findCombatant(child.value, id);
      if (!hasCondition(combatant, 'prone')) return;
      const by = combatant.effects.find(({ modifiers }) => modifiers.pinned);
      if (by) this.prevent(child, by.id);
      this.walk(child, id, this.halfSpeed(child, combatant));
      this.change(child, id, (value) => removeCondition(value, 'prone'));
    });
  }

  /** The Disengage action: provokes no opportunity attack this turn. */
  disengage(
    ctx: Context<C>,
    id: string,
    cost: Cost = 'action',
  ): Promise<Result<C>> {
    return this.act(ctx, 'Disengage', async (child) => {
      this.pay(child, id, cost, { mount: true });
      this.apply(child, id, {
        id: COMBAT_EFFECTS.disengaged,
        until: this.untilTurnEnds(child),
      });
    });
  }

  /**
   * To be called right before a creature leaves the reach of others by its own
   * movement, action or reaction: offers each of them an opportunity attack,
   * and gives those made. They stop once the creature cannot move any more.
   */
  async leaveReach(
    ctx: Context<C>,
    id: string,
    threats: readonly Threat[],
  ): Promise<Attack[]> {
    const made: Attack[] = [];
    for (const threat of threats) {
      const mover = findCombatant(ctx.value, id);
      if (
        mover.dead ||
        currentSpeed(mover) === 0 ||
        hasEffect(mover, COMBAT_EFFECTS.disengaged)
      ) {
        break;
      }
      const {
        attacker,
        weapon = UNARMED_STRIKE.id,
        distance = ADJACENT,
      } = threat;
      const watcher = findCombatant(ctx.value, attacker);
      const used = findWeapon(watcher, weapon);
      if (
        !statusOf(watcher).reaction ||
        deniedBy(watcher, 'opportunity') !== null ||
        isApart(watcher, mover) ||
        used.ranged ||
        distance > weaponReach(used) ||
        threat.cover === 'total' ||
        isCharmedBy(watcher, id) ||
        threat.unseen?.includes('target') ||
        !canSee(statusOf(watcher), mover, distance)
      ) {
        continue;
      }
      const question = {
        creature: attacker,
        source: 'opportunity-attack',
        target: id,
      };
      if (!(await ask(this.decide, 'reaction', question, ctx.signal))) continue;
      const run = await this.attack(ctx, {
        ...threat,
        target: id,
        weapon,
        distance,
        cost: 'reaction',
      });
      if (run.status === 'success') made.push(run.value);
    }
    return made;
  }

  /**
   * Grapples with a free hand, in place of an attack. The target is grappled
   * if the saving throw given back fails; it may be one size larger at most.
   */
  grapple(
    ctx: Context<C>,
    request: ManeuverRequest,
  ): Promise<Result<CombatTest>> {
    const { attacker, target } = request;
    return this.action(ctx, 'Grapple', async (child) => {
      if (handsLeft(child.value, attacker) < 1) {
        child.refuse({
          code: 'combat.no-free-hand',
          detail: { weapon: UNARMED_STRIKE.id },
        });
      }
      return this.overpower(child, request, 'grappled', (difficulty) => {
        this.change(child, target, (value) =>
          addCondition(value, {
            condition: 'grappled',
            source: attacker,
            data: { difficulty, hand: true },
          }),
        );
      });
    });
  }

  /**
   * Shoves in place of an attack: the target falls prone, or is pushed 5 feet
   * away, if the saving throw given back fails. It may be one size larger at
   * most.
   */
  shove(
    ctx: Context<C>,
    { effect, ...request }: ManeuverRequest & { effect: 'prone' | 'push' },
  ): Promise<Result<CombatTest>> {
    const { attacker, target } = request;
    return this.action(ctx, 'Shove', (child) =>
      this.overpower(child, request, effect === 'prone' ? effect : null, () =>
        effect === 'push'
          ? this.push(child, target, attacker, SHOVE)
          : this.knockProne(child, target, attacker),
      ),
    );
  }

  /**
   * Tries to escape a grapple, the first one unless `grappler` is given, with
   * the better of athletics and acrobatics unless `skill` is.
   */
  escape(
    ctx: Context<C>,
    id: string,
    {
      grappler,
      skill,
      cost = 'action',
      situation,
    }: {
      grappler?: string;
      skill?: 'athletics' | 'acrobatics';
      cost?: Cost;
      situation?: Omit<Situation, 'difficulty'>;
    } = {},
  ): Promise<Result<CombatTest>> {
    return this.action(ctx, 'Escape', async (child) => {
      const grapple = grappleOn(child.value, id, grappler);
      if (!grapple) {
        return child.refuse({ code: 'combat.not-grappled', detail: { id } });
      }
      this.pay(child, id, cost);
      const difficulty = escapeDifficulty(child.value, grapple);
      const combatant = findCombatant(child.value, id);
      const test = (used: Skill) =>
        skillCheck(combatant.creature, used, { ...situation, difficulty });
      const made = await this.roll(
        child,
        combatant,
        skill ? test(skill) : betterTest(test('athletics'), test('acrobatics')),
        ['grappled'],
      );
      if (made.result?.success) this.free(child, id, grapple.source);
      return made;
    });
  }

  /**
   * Slips out of what holds it, a grapple or bonds, for 5 feet of movement: the
   * first one unless `effect` is given. Only for who is `unhindered`, and not
   * out of a spell, which does not hold it.
   */
  slip(
    ctx: Context<C>,
    id: string,
    { effect }: { effect?: string } = {},
  ): Promise<Result<C>> {
    return this.act(ctx, 'Slip out', async (child) => {
      const combatant = findCombatant(child.value, id);
      const hold = combatant.effects.find(
        (one) =>
          (effect === undefined || one.id === effect) &&
          !isMagical(one) &&
          one.conditions.some((condition) => HOLDS.includes(condition)),
      );
      if (!hold || !isUnhindered(combatant)) {
        return child.refuse({ code: 'combat.no-effect', detail: { id } });
      }
      this.change(child, id, (value) => endEffect(value, hold.id, hold.source));
      this.walk(child, id, SLIP);
    });
  }

  /** Lets go of a grappled creature, at any time. */
  release(ctx: Context<C>, id: string, target: string): void {
    this.free(ctx, target, id);
  }

  /**
   * The Help action. For first aid, see `firstAid`. Being close enough is up
   * to the game.
   */
  help(
    ctx: Context<C>,
    id: string,
    aid: Aid,
    cost: Cost = 'action',
  ): Promise<Result<C>> {
    return this.act(ctx, 'Help', async (child) => {
      this.pay(child, id, cost);
      const until = untilNextTurn(child.value, id);
      if ('target' in aid) {
        this.apply(child, aid.target, {
          id: COMBAT_EFFECTS.helpAttack,
          source: id,
          until,
          data: { allies: aid.allies },
        });
        return;
      }
      const { skill, ally } = aid;
      if (!findCombatant(child.value, id).creature.skills[skill]) {
        child.refuse({ code: 'combat.untrained', detail: { skill } });
      }
      this.apply(child, ally, {
        id: COMBAT_EFFECTS.helpCheck,
        source: id,
        until,
        data: { skill },
      });
    });
  }

  /**
   * Stabilizes a dying creature, or wakes up one that was knocked out, with a
   * check of medicine.
   */
  firstAid(
    ctx: Context<C>,
    id: string,
    target: string,
    { cost, situation }: { cost?: Cost; situation?: Situation } = {},
  ): Promise<Result<CombatTest>> {
    return this.action(ctx, 'First aid', async (child) => {
      const made = await this.check(child, id, {
        skill: 'medicine',
        cost,
        situation: { difficulty: FIRST_AID_DIFFICULTY, ...situation },
      });
      if (made.result?.success) {
        this.change(child, target, (value) =>
          isKnockedOut(value) ? wakeUp(value) : stabilize(value),
        );
      }
      return made;
    });
  }

  /**
   * The Hide action: invisible on a success, until it attacks, casts a spell
   * aloud or is found. The total is what it takes to find it. Whether there is
   * somewhere to hide is up to the game, and so is what else gives it away, as
   * a noise: `endOn` with `speaks`.
   */
  hide(
    ctx: Context<C>,
    id: string,
    { cost, situation }: { cost?: Cost; situation?: Situation } = {},
  ): Promise<Result<CombatTest>> {
    return this.action(ctx, 'Hide', async (child) => {
      const made = await this.check(child, id, {
        skill: 'stealth',
        cost,
        situation: { difficulty: HIDE_DIFFICULTY, ...situation },
      });
      if (made.result?.success) {
        this.apply(child, id, {
          id: COMBAT_EFFECTS.hidden,
          endsOn: ['attacks', 'speaks'],
          conditions: ['invisible'],
          data: { difficulty: made.result.total ?? HIDE_DIFFICULTY },
        });
      }
      return made;
    });
  }

  /**
   * The Search action. With perception, `target` is a hidden creature to find:
   * its difficulty is known, and it is no longer hidden once found.
   */
  search(
    ctx: Context<C>,
    id: string,
    { target, ...request }: SkillRequest<SearchSkill> & { target?: string },
  ): Promise<Result<CombatTest>> {
    return this.action(ctx, 'Search', async (child) => {
      const hidden =
        target !== undefined && request.skill === 'perception'
          ? findCombatant(child.value, target).effects.find(
              (effect) => effect.id === COMBAT_EFFECTS.hidden,
            )
          : undefined;
      const made = await this.check(child, id, {
        ...request,
        situation: {
          ...(hidden && { difficulty: hidden.data['difficulty'] as number }),
          ...request.situation,
        },
      });
      if (target !== undefined && hidden && made.result?.success) {
        this.change(child, target, (value) => endEffect(value, hidden.id));
      }
      return made;
    });
  }

  /** The Study action: what the check teaches is up to the game. */
  study(
    ctx: Context<C>,
    id: string,
    request: SkillRequest<StudySkill>,
  ): Promise<Result<CombatTest>> {
    return this.action(ctx, 'Study', (child) => this.check(child, id, request));
  }

  /**
   * The Influence action, on a creature that hesitates. The difficulty is its
   * intelligence, 15 at least. What it then does is up to the game.
   */
  influence(
    ctx: Context<C>,
    id: string,
    { target, ...request }: SkillRequest<InfluenceSkill> & { target: string },
  ): Promise<Result<CombatTest>> {
    return this.action(ctx, 'Influence', (child) => {
      const listener = findCombatant(child.value, target);
      const { situation } = request;
      const { intelligence } = listener.creature.abilities;
      return this.check(child, id, {
        ...request,
        situation: {
          difficulty: Math.max(INFLUENCE_DIFFICULTY, intelligence),
          ...situation,
          advantage: [
            ...(situation?.advantage ?? []),
            ...(isCharmedBy(listener, id) ? ['target charmed'] : []),
          ],
        },
      });
    });
  }

  /** Handles an object for free, once per turn; then, it takes `utilize`. */
  interact(ctx: Context<C>, id: string): Promise<Result<C>> {
    return this.act(ctx, 'Interact', async (child) => {
      const { budget } = this.checkAble(child, id);
      this.checkTurn(child, id);
      if (!budget.interaction) {
        child.refuse({
          code: 'combat.spent',
          detail: { cost: 'interaction' },
        });
      }
      this.edit(child, id, (combatant) => {
        combatant.budget.interaction = false;
      });
    });
  }

  /** The Utilize action: what the object does is up to the game. */
  utilize(
    ctx: Context<C>,
    id: string,
    cost: Cost = 'action',
  ): Promise<Result<C>> {
    return this.act(ctx, 'Utilize', async (child) => {
      this.pay(child, id, cost);
    });
  }

  /**
   * Puts on a shield, or puts down its own with `null`, with the Utilize
   * action. An armor takes minutes: see `ARMOR_MINUTES`.
   */
  changeShield(
    ctx: Context<C>,
    id: string,
    shield: Shield | null,
  ): Promise<Result<C>> {
    return this.act(ctx, 'Change the shield', async (child) => {
      this.pay(child, id, 'action');
      const { gear } = findCombatant(child.value, id);
      if ((gear.shield === null) === (shield === null)) {
        child.refuse({ code: 'combat.shield', detail: { id } });
      }
      if (shield && handsLeft(child.value, id) < 1) {
        child.refuse({
          code: 'combat.no-free-hand',
          detail: { weapon: shield.id },
        });
      }
      this.edit(child, id, (combatant) => {
        combatant.gear.shield = shield;
      });
    });
  }

  /**
   * The Ready action, until the start of its next turn. When the `trigger`
   * happens, the game calls `trigger`.
   */
  ready(
    ctx: Context<C>,
    id: string,
    { trigger, response }: { trigger: string; response: 'action' | 'move' },
  ): Promise<Result<C>> {
    return this.act(ctx, 'Ready', async (child) => {
      this.pay(child, id, 'action');
      this.apply(child, id, {
        id: COMBAT_EFFECTS.ready,
        until: untilNextTurn(child.value, id),
        data: { trigger, response },
      });
    });
  }

  /**
   * Offers its reaction to a creature that was ready; whether it was used. The
   * game then does the action, with a `cost` of `null`; for a move, its speed
   * is there for `move` until the turn being played ends.
   */
  async trigger(ctx: Context<C>, id: string): Promise<boolean> {
    const ready = findCombatant(ctx.value, id).effects.find(
      (effect) => effect.id === COMBAT_EFFECTS.ready,
    );
    if (!ready || !(await this.react(ctx, id, ready.id))) return false;
    this.change(ctx, id, (value) => endEffect(value, ready.id));
    if (ready.data['response'] === 'move') {
      const own = ctx.value.turn.current === id;
      this.edit(ctx, id, ({ budget }) => {
        if (own) budget.dashes += 1;
        else Object.assign(budget, { moved: 0, dashes: 0 });
      });
      this.apply(ctx, id, {
        id: COMBAT_EFFECTS.readiedMove,
        until: this.untilTurnEnds(ctx),
      });
    }
    return true;
  }

  /** Runs an action as one step: a refusal undoes it, and only it. */
  private act(
    ctx: Context<C>,
    label: string,
    middleware: Middleware<C, CombatRefusal>,
  ): Promise<Result<C>> {
    const pipeline = new Pipeline<C, CombatRefusal>();
    pipeline.use({
      label,
      source: COMBAT_RULES,
      order: actionOrder.action,
      middleware,
    });
    return ctx.run(pipeline, (value) => value) as Promise<Result<C>>;
  }

  /**
   * Resolves something kept in `pending` meanwhile, for the packages of rules
   * above this one. What was there comes back afterwards: an effect of an
   * attack may start another one.
   */
  async resolve<K extends keyof CombatState['pending'], T>(
    ctx: Context<C>,
    kind: K,
    value: CombatState['pending'][K],
    fn: (child: Context<C>) => Promise<Result<T>>,
  ): Promise<Result<T>> {
    const previous = ctx.value.pending[kind];
    const set = (child: Context<C>, content: CombatState['pending'][K]) =>
      child.update((draft) => {
        (draft as CombatState).pending[kind] = content;
      });

    let resolved: Result<T> | undefined;
    const done = await this.act(ctx, `Resolve: ${kind}`, async (child) => {
      set(child, value);
      resolved = await fn(child);
      if (resolved.status === 'failure') child.refuse(resolved.reason);
      set(child, previous);
    });
    // The journal of the whole, with what was applied.
    if (done.status === 'failure') return done as Result<T>;
    return { ...(resolved as Result<T>), journal: done.journal };
  }

  /**
   * Runs an action of the game as one step, and gives what `fn` returns. A
   * refusal, from `child.refuse`, undoes it, and only it.
   */
  async action<T>(
    ctx: Context<C>,
    label: string,
    fn: (child: Context<C>) => Promise<T>,
  ): Promise<Result<T>> {
    let value: T | undefined;
    const done = await this.act(ctx, label, async (child) => {
      value = await fn(child);
    });
    if (done.status === 'failure') return done as Result<T>;
    return { ...done, value: value as T };
  }

  /** Rolls a test of the sheet, whose refusal becomes that of the action. */
  private async roll(
    ctx: Context<C>,
    combatant: Combatant,
    test: SheetTest,
    against: readonly Condition[] = [],
  ): Promise<CombatTest> {
    return valueOf(
      ctx,
      await this.test(ctx, combatTest(combatant, test, null, against)),
    );
  }

  /** Pays for an action, then makes the check it asks for. */
  private async check(
    ctx: Context<C>,
    id: string,
    { skill, cost = 'action', ability, situation }: SkillRequest,
  ): Promise<CombatTest> {
    this.pay(ctx, id, cost);
    const combatant = findCombatant(ctx.value, id);
    const test = skillCheck(combatant.creature, skill, {
      ...situation,
      ...(ability && { ability }),
    });
    return this.roll(ctx, combatant, test);
  }

  /** An unarmed strike that the target avoids with a saving throw. */
  private async overpower(
    ctx: Context<C>,
    request: ManeuverRequest,
    condition: Condition | null,
    fn: (difficulty: number) => void | Promise<void>,
  ): Promise<CombatTest> {
    const { attacker, target, distance, cost = 'action' } = request;
    checkCount('distance', distance);
    const striker = findCombatant(ctx.value, attacker);
    const { creature } = striker;
    const victim = findCombatant(ctx.value, target);
    this.checkTarget(ctx, attacker, target);
    if (distance > ADJACENT) {
      ctx.refuse({
        code: 'combat.out-of-range',
        detail: { distance, max: ADJACENT },
      });
    }
    if (sizeGap(formOf(victim), formOf(striker)) > 1) {
      ctx.refuse({ code: 'combat.too-large', detail: { id: target } });
    }
    this.payAttack(ctx, attacker, cost);
    const difficulty = strikeDifficulty(creature);
    const situation = { ...request.situation, difficulty };
    const strength = savingThrow(victim.creature, 'strength', situation);
    const dexterity = savingThrow(victim.creature, 'dexterity', situation);
    const chosen = { strength, dexterity };
    const save = await this.roll(
      ctx,
      victim,
      request.save ? chosen[request.save] : betterTest(strength, dexterity),
      condition ? [condition] : [],
    );
    if (attacker !== target) this.endOn(ctx, attacker, 'affects');
    if (!save.result?.success) await fn(difficulty);
    return save;
  }

  /** Until the end of the turn being played; a round out of a fight. */
  private untilTurnEnds({ value }: Context<C>): Until {
    const { current, round } = value.turn;
    return isOutside(value)
      ? { seconds: ROUND }
      : { id: current as string, round, phase: 'end' };
  }

  /** Ends the grapple of a creature on another, if there is one. */
  private free(ctx: Context<C>, id: string, grappler: string | null): void {
    this.change(ctx, id, (value) =>
      conditionsOf(value).some(
        ({ condition, source }) =>
          condition === 'grappled' && source === grappler,
      )
        ? removeCondition(value, 'grappled', grappler)
        : value,
    );
  }

  /** After a change of size: who no longer fits on a mount falls from it. */
  private refit(ctx: Context<C>, id: string): void {
    for (const rider of [id, ...ridersOf(ctx.value, id)]) {
      const { riding } = findCombatant(ctx.value, rider);
      if (!riding) continue;
      const [steed, load] = [riding.mount, rider].map((who) =>
        formOf(findCombatant(ctx.value, who)),
      );
      if (sizeGap(steed, load) < 1) this.throwOff(ctx, rider);
    }
  }

  /** Those who may act on a test, in the order of the fight. */
  private witnessesOf(state: Readonly<C>, { creature }: CombatTest): Witness[] {
    return Object.entries(state.combatants).flatMap(([id, combatant]) =>
      !combatant.dead &&
      combatant.effects.some((effect) => this.witnessing.has(effect.id))
        ? [
            {
              ...statusOf(combatant),
              distance: this.distance(state, creature, id),
            },
          ]
        : [],
    );
  }

  /** Takes a rider off its mount, if it has one. */
  private throwOff(ctx: Context<C>, id: string): void {
    const { riding } = findCombatant(ctx.value, id);
    if (!riding) return;
    this.edit(ctx, id, (combatant) => {
      combatant.riding = null;
    });
    this.record(ctx, {
      name: 'combat.unseated',
      data: { id, mount: riding.mount },
    });
    this.placement?.unseated(ctx, { id, mount: riding.mount });
  }

  /** What shakes a creature shakes who rides it, or itself on its mount. */
  private async jolt(ctx: Context<C>, id: string): Promise<void> {
    const { riding } = findCombatant(ctx.value, id);
    const riders = ridersOf(ctx.value, id);
    for (const rider of riding ? [id] : riders) {
      valueOf(ctx, await this.unseat(ctx, rider));
    }
  }

  /** What it takes to stand up, mount or dismount. */
  private halfSpeed(ctx: Context<C>, combatant: Combatant): number {
    const speed = currentSpeed(combatant);
    if (speed === 0) {
      ctx.refuse({
        code: 'combat.no-movement',
        detail: { needed: 0, left: 0 },
      });
    }
    return Math.floor(speed / 2);
  }

  private checkOnFoot(ctx: Context<C>, { riding }: Combatant): void {
    if (!riding) return;
    const { mount } = riding;
    ctx.refuse({ code: 'combat.mounted', detail: { mount } });
  }

  private checkUpright(ctx: Context<C>, combatant: Combatant): void {
    if (!hasCondition(combatant, 'prone')) return;
    const { id } = combatant.creature;
    ctx.refuse({ code: 'combat.prone', detail: { id } });
  }

  /**
   * After a change: the effects that a creature no longer concentrates on end,
   * and so does the concentration on effects that are all over.
   */
  private loosen(ctx: Context<C>, id: string, old: Combatant): void {
    const { effects } = findCombatant(ctx.value, id);
    if (concentrationOf(old) && !concentrationOf({ effects })) {
      for (const other of Object.keys(ctx.value.combatants)) {
        this.change(ctx, other, (value) =>
          value.effects.some(({ heldBy }) => heldBy === id)
            ? withEffects(
                value,
                value.effects.filter(({ heldBy }) => heldBy !== id),
              )
            : value,
        );
      }
      this.placement?.released?.(ctx, id);
    }
    const holders = old.effects.flatMap(({ heldBy }) => heldBy ?? []);
    for (const holder of new Set(holders)) {
      if (holdsNothing(ctx.value, holder)) {
        this.change(ctx, holder, (value) => endEffect(value, CONCENTRATION));
      }
    }
  }

  /** Ends the effects on the next roll that this one used up. */
  private useUp(ctx: Context<C>, test: CombatTest): void {
    for (const side of ['roller', 'target'] as const) {
      const id = test[side]?.id;
      if (id === undefined || !Object.hasOwn(ctx.value.combatants, id))
        continue;
      this.change(ctx, id, (value) =>
        withEffects(value, withoutUsed(test, side, value.effects)),
      );
      if (side === 'target') this.endOn(ctx, id, 'targeted');
    }
  }

  /** Pays what was used up while a roll was being resolved. */
  private settle(ctx: Context<C>, { spent }: Spendable): void {
    for (const spending of spent) {
      this.change(ctx, spending.creature, (value) => pay(value, spending));
      if ('cost' in spending) this.endOn(ctx, spending.creature, 'acts');
    }
  }

  /** Rolls again the saving throws that end the effects of a combatant. */
  private async repeatSaves(
    ctx: Context<C>,
    phase: 'start' | 'end',
  ): Promise<void> {
    const id = ctx.value.turn.current as string;
    const { dead, effects } = findCombatant(ctx.value, id);
    if (dead) return;
    for (const { id: effect, source, save, conditions } of effects) {
      if (save?.phase !== phase) continue;
      const combatant = findCombatant(ctx.value, id);
      const { ability, difficulty } = save;
      const test = savingThrow(combatant.creature, ability, { difficulty });
      const { result } = valueOf(
        ctx,
        await this.test(ctx, combatTest(combatant, test, null, conditions)),
      );
      if (!result) throw new Error(`The save of "${effect}" was not resolved`);
      if (result.success) {
        this.change(ctx, id, (value) => endEffect(value, effect, source));
      }
    }
  }

  /** Changes a combatant in place, when nothing can follow from it. */
  private edit(
    ctx: Context<C>,
    id: string,
    fn: (draft: Combatant) => void,
  ): void {
    ctx.update((draft) => fn((draft as CombatState).combatants[id]));
  }

  private record(ctx: Context<C>, event: CombatState['events'][number]): void {
    ctx.update((draft) => {
      (draft as CombatState).events.push(event);
    });
  }

  private regain(ctx: Context<C>, id: string, total: number): void {
    const { current } = findCombatant(ctx.value, id).hitPoints;
    this.change(ctx, id, (combatant) => regainHitPoints(combatant, total));
    const amount = findCombatant(ctx.value, id).hitPoints.current - current;
    if (amount > 0) {
      this.record(ctx, { name: 'combat.healed', data: { id, amount } });
    }
  }

  /** Refuses what a creature cannot do now, whatever it costs. */
  private checkAble(ctx: Context<C>, id: string): Combatant {
    const combatant = findCombatant(ctx.value, id);
    const detail = { id };
    if (combatant.dead) ctx.refuse({ code: 'combat.dead', detail });
    if (isIncapacitated(combatant)) {
      ctx.refuse({ code: 'combat.incapacitated', detail });
    }
    return combatant;
  }

  private checkTarget(ctx: Context<C>, attacker: string, target: string): void {
    const [striker, victim] = [attacker, target].map((id) =>
      findCombatant(ctx.value, id),
    );
    if (victim.dead) {
      ctx.refuse({ code: 'combat.dead', detail: { id: target } });
    }
    if (striker !== victim && isApart(striker, victim)) {
      ctx.refuse({ code: 'combat.away', detail: { id: target } });
    }
    if (isCharmedBy(striker, target)) {
      ctx.refuse({ code: 'combat.charmed', detail: { by: target } });
    }
  }

  /** Refuses what an effect keeps a creature from doing. */
  private prevent(ctx: Context<C>, by: string): never {
    return ctx.refuse({ code: 'combat.prevented', detail: { by } });
  }

  /** A controlled mount plays on the turn of its rider, not on its own. */
  private checkTurn(ctx: Context<C>, id: string): void {
    if (isOutside(ctx.value)) return;
    if (ctx.value.turn.current !== (controllerOf(ctx.value, id) ?? id)) {
      ctx.refuse({ code: 'combat.not-its-turn', detail: { id } });
    }
  }

  /**
   * `mount` for the actions that a controlled mount may take. An attack ends by
   * itself, once rolled, what `acts` would end before it.
   */
  private pay(
    ctx: Context<C>,
    id: string,
    cost: Cost,
    {
      mount = false,
      attack = false,
    }: { mount?: boolean; attack?: boolean } = {},
  ): void {
    const combatant = this.checkAble(ctx, id);
    const { budget, effects } = combatant;
    const denied = deniedBy(combatant, cost);
    if (denied !== null) this.prevent(ctx, denied);
    if (isOutside(ctx.value)) {
      if (!attack) this.endOn(ctx, id, 'acts');
      return;
    }
    if (cost !== 'reaction') {
      this.checkTurn(ctx, id);
      const by = controllerOf(ctx.value, id);
      if (by !== null && !mount) {
        ctx.refuse({ code: 'combat.controlled', detail: { by } });
      }
    }
    if (!budget[cost]) ctx.refuse({ code: 'combat.spent', detail: { cost } });
    const slowed = effects.find(({ modifiers }) => modifiers.oneAction);
    if (
      slowed &&
      cost !== 'reaction' &&
      !(budget.action && budget.bonusAction)
    ) {
      this.prevent(ctx, slowed.id);
    }
    this.edit(ctx, id, (combatant) => {
      combatant.budget[cost] = false;
    });
    if (!attack) this.endOn(ctx, id, 'acts');
  }

  /** One Attack action pays for all the attacks it gives. */
  private payAttack(
    ctx: Context<C>,
    id: string,
    cost: Cost | null,
    { attack = false }: { attack?: boolean } = {},
  ): void {
    const combatant = this.checkAble(ctx, id);
    const denied = deniedBy(combatant, 'attack');
    if (denied !== null) this.prevent(ctx, denied);
    const { budget, attacksPerAction, effects } = combatant;
    if (cost === null) return;
    if (cost !== 'action') return this.pay(ctx, id, cost, { attack });
    this.checkTurn(ctx, id);
    const more = budget.attacks > 0;
    if (!more) this.pay(ctx, id, cost, { attack });
    const attacks = modifiersOf(effects, 'oneAttack').some(Boolean)
      ? 1
      : attacksPerAction;
    this.edit(ctx, id, (draft) => {
      if (!more) Object.assign(draft.budget, { fired: [], followUp: 'attack' });
      draft.budget.attacks = more ? budget.attacks - 1 : attacks - 1;
    });
  }

  /** What an attack with the Attack action leaves for the next ones. */
  private track(ctx: Context<C>, { request, thrown }: Attack): void {
    const { attacker, weapon: id } = request;
    const combatant = findCombatant(ctx.value, attacker);
    const { properties } = findWeapon(combatant, id);
    if (properties.includes('loading')) {
      if (combatant.budget.fired.includes(id)) {
        ctx.refuse({ code: 'combat.loading', detail: { weapon: id } });
      }
      this.edit(ctx, attacker, ({ budget }) => {
        budget.fired.push(id);
      });
    }
    if (properties.includes('light')) {
      this.edit(ctx, attacker, ({ budget }) => {
        budget.light.push({ weapon: id, thrown });
      });
    }
  }

  /** Pays for an attack that another one allows. */
  private payExtra(
    ctx: Context<C>,
    { request, mastery, thrown }: Attack,
    extra: 'light' | 'cleave',
  ): void {
    const { attacker, target, weapon: id } = request;
    const combatant = this.checkAble(ctx, attacker);
    const { budget, wielded } = combatant;
    const refusal = { code: 'combat.no-extra', detail: { extra } } as const;

    if (extra === 'cleave') {
      const { cleave } = budget;
      if (
        !cleave ||
        cleave.used ||
        cleave.weapon !== id ||
        cleave.target === target ||
        thrown
      ) {
        return ctx.refuse(refusal);
      }
      this.edit(ctx, attacker, (draft) => {
        draft.budget.cleave = { ...cleave, used: true };
      });
      return;
    }

    this.checkTurn(ctx, attacker);
    // Two weapons of one kind have the same id.
    const pair = wielded.filter((other) => other === id).length > 1;
    if (
      budget.lightUsed ||
      !findWeapon(combatant, id).properties.includes('light') ||
      !budget.light.some((used) => used.weapon !== id || used.thrown || pair)
    ) {
      ctx.refuse(refusal);
    }
    if (mastery !== 'nick')
      this.pay(ctx, attacker, 'bonusAction', { attack: true });
    this.edit(ctx, attacker, (draft) => {
      draft.budget.lightUsed = true;
    });
  }

  private walk(
    ctx: Context<C>,
    id: string,
    needed: number,
    movement: Movement = 'walk',
  ): void {
    const combatant = findCombatant(ctx.value, id);
    if (combatant.dead) ctx.refuse({ code: 'combat.dead', detail: { id } });
    if (!hasEffect(combatant, COMBAT_EFFECTS.readiedMove)) {
      this.checkTurn(ctx, id);
    }
    const left = movementLeft(combatant, movement);
    if (needed > left) {
      ctx.refuse({ code: 'combat.no-movement', detail: { needed, left } });
    }
    this.edit(ctx, id, ({ budget }) => {
      budget.moved += needed;
    });
  }

  private checkRange(
    ctx: Context<C>,
    weapon: Weapon,
    { request: { distance }, thrown }: Attack,
  ): void {
    const shot = weapon.ranged || thrown;
    if (shot && !weapon.range) throw new Error(`"${weapon.id}" has no range`);
    const max = shot && weapon.range ? weapon.range.long : weaponReach(weapon);
    if (distance > max) {
      ctx.refuse({ code: 'combat.out-of-range', detail: { distance, max } });
    }
  }

  private checkHands(
    ctx: Context<C>,
    attacker: Combatant,
    weapon: Weapon,
    twoHands: boolean,
  ): void {
    const { id, properties } = weapon;
    if (properties.includes('natural')) return;
    const detail = { weapon: id };
    if (!attacker.wielded.includes(id)) {
      ctx.refuse({ code: 'combat.not-wielded', detail });
    }
    // The other hand holds the weapon too, or loads it.
    const both =
      isInBothHands(attacker, weapon, twoHands) ||
      properties.includes('ammunition');
    if (both && handsLeft(ctx.value, attacker.creature.id) < 1) {
      ctx.refuse({ code: 'combat.no-free-hand', detail });
    }
  }

  private registerAttack(): void {
    const { attack: pipeline } = this.pipelines;
    const source = COMBAT_RULES;

    const read = (ctx: Context<C>) => {
      const attack = ctx.value.pending.attack as Attack;
      const { request } = attack;
      const attacker = findCombatant(ctx.value, request.attacker);
      const target = findCombatant(ctx.value, request.target);
      const weapon = findWeapon(attacker, request.weapon);
      return { attack, request, attacker, target, weapon };
    };

    pipeline.use({
      label: 'Check the attack',
      source,
      order: attackOrder.check,
      middleware: async (ctx) => {
        const { attack, request, attacker, weapon } = read(ctx);
        const { cost = 'action', extra, twoHands = false } = request;
        this.checkTarget(ctx, request.attacker, request.target);
        if (request.cover === 'total') {
          ctx.refuse({
            code: 'combat.covered',
            detail: { target: request.target },
          });
        }
        if (request.knockOut && (weapon.ranged || attack.thrown)) {
          ctx.refuse({
            code: 'combat.not-melee',
            detail: { weapon: weapon.id },
          });
        }
        const held = deniedBy(attacker, 'shoot');
        if (held !== null && (weapon.ranged || attack.thrown)) {
          this.prevent(ctx, held);
        }
        this.checkRange(ctx, weapon, attack);
        this.checkHands(ctx, attacker, weapon, twoHands);
        if (extra) this.payExtra(ctx, attack, extra);
        else {
          this.payAttack(ctx, request.attacker, cost, { attack: true });
          if (cost === 'action') this.track(ctx, attack);
        }

        const shoots = weapon.properties.includes('ammunition');
        const shot = weapon.ammunition ?? weapon.id;
        const left = Object.hasOwn(attacker.ammunition, shot)
          ? attacker.ammunition[shot]
          : 0;
        if (shoots && left < 1) {
          ctx.refuse({
            code: 'combat.no-ammunition',
            detail: { weapon: weapon.id },
          });
        }
        this.edit(ctx, request.attacker, (combatant) => {
          if (shoots) combatant.ammunition[shot] = left - 1;
          if (attack.thrown) {
            combatant.wielded = release(combatant.wielded, weapon.id);
          }
        });
        await ctx.next();
      },
    });

    pipeline.use({
      label: 'Roll the attack',
      source,
      order: attackOrder.roll,
      middleware: async (ctx) => {
        const { request, attacker, target, weapon } = read(ctx);
        const test = attackTest(attacker, target, weapon, request);
        const value = valueOf(ctx, await this.strike(ctx, test));
        if (!value.result) throw new Error('The attack was not resolved');
        ctx.update((draft) => {
          ((draft as CombatState).pending.attack as Attack).test = value;
        });
        this.endOn(ctx, request.attacker, 'attacks');
        await ctx.next();
      },
    });

    pipeline.use({
      label: 'Deal the damage',
      source,
      order: attackOrder.damage,
      middleware: async (ctx) => {
        const { attack, request, attacker, weapon } = read(ctx);
        const { test } = attack;
        const result = test?.result;
        if (test && result?.success) {
          const run = await this.damage(ctx, {
            target: request.target,
            attacker: request.attacker,
            critical: result.critical,
            knockOut: request.knockOut,
            strike: {
              weapon,
              thrown: attack.thrown,
              twoHands: isInBothHands(attacker, weapon, request.twoHands),
              ability: abilityBonus(attacker.creature, test.ability),
              natural: result.natural,
              extra: request.extra ?? null,
            },
            parts: [
              {
                ...weaponDamage(attacker.creature, weapon, {
                  ability: test.ability,
                  twoHands:
                    request.twoHands ||
                    weapon.properties.includes('two-handed'),
                  extra: request.extra !== undefined,
                }),
                ...(request.damageType && { type: request.damageType }),
              },
              ...(request.added ?? []),
            ],
          });
          const value = valueOf(ctx, run);
          ctx.update((draft) => {
            ((draft as CombatState).pending.attack as Attack).damage = value;
          });
        }
        await ctx.next();
      },
    });

    pipeline.use({
      label: 'Use the mastery',
      source,
      order: attackOrder.mastery,
      middleware: async (ctx) => {
        await applyMastery(this, ctx);
        await ctx.next();
      },
    });
  }

  private registerTurn(): void {
    const source = COMBAT_RULES;
    const expire = (ctx: Context<C>, phase: 'start' | 'end') => {
      const { current, round } = ctx.value.turn;
      const until = { id: current as string, round, phase };
      for (const id of Object.keys(ctx.value.combatants)) {
        this.change(ctx, id, (value) =>
          withEffects(value, expireEffects(value.effects, until)),
        );
      }
    };

    this.turn.start.use({
      label: 'Start of turn',
      source,
      order: startOrder.refresh,
      middleware: async (ctx) => {
        expire(ctx, 'start');
        const id = ctx.value.turn.current as string;
        this.edit(ctx, id, (combatant) => {
          Object.assign(combatant.budget, freshBudget());
          combatant.dodging = false;
        });
        // Once per turn, whoever plays it.
        for (const [other, { budget }] of Object.entries(
          ctx.value.combatants,
        )) {
          if (!budget.cleave) continue;
          this.edit(ctx, other, (combatant) => {
            combatant.budget.cleave = null;
          });
        }
        for (const other of Object.keys(ctx.value.combatants)) {
          this.recover(ctx, other, 'each-turn');
          this.change(ctx, other, renewed);
        }
        if (!findCombatant(ctx.value, id).dead) {
          this.recover(ctx, id, 'turn-start');
        }
        await ctx.next();
      },
    });

    this.turn.start.use({
      label: 'Repeated saving throws',
      source,
      order: startOrder.saves,
      middleware: async (ctx) => {
        await this.repeatSaves(ctx, 'start');
        await ctx.next();
      },
    });

    this.turn.start.use({
      label: 'Death saving throw',
      source,
      order: startOrder['death-save'],
      middleware: async (ctx) => {
        const id = ctx.value.turn.current as string;
        const combatant = findCombatant(ctx.value, id);
        if (isDying(combatant)) {
          const { result } = valueOf(
            ctx,
            await this.test(ctx, deathSaveTest(combatant)),
          );
          if (!result) throw new Error('The death save was not resolved');
          if (result.natural === 20) this.regain(ctx, id, 1);
          else {
            this.change(ctx, id, (value) =>
              result.success
                ? passDeathSave(value)
                : failDeathSave(value, result.natural === 1 ? 2 : 1),
            );
          }
        }
        await ctx.next();
      },
    });

    this.turn.end.use({
      label: 'Repeated saving throws',
      source,
      order: endOrder.saves,
      middleware: async (ctx) => {
        await this.repeatSaves(ctx, 'end');
        await ctx.next();
      },
    });

    this.turn.end.use({
      label: 'End of turn',
      source,
      order: endOrder.expire,
      middleware: async (ctx) => {
        expire(ctx, 'end');
        await ctx.next();
      },
    });
  }
}
