import { savingThrow, type Situation } from '@fdw-dnd5/character';
import { d20Order, d20Pipeline } from '@fdw-dnd5/core';
import {
  ask,
  conditionsOf,
  createEffect,
  declineAll,
  effectSource,
  effectsInTime,
  effectsInTurns,
  endEffectsOn,
  expireEffects,
  hasCondition,
  isIncapacitated,
  recoverResources,
  resourceLeft,
  spendResource,
  toTurns,
  type Decide,
  type EffectInput,
  type EndingEvent,
  type Recovery,
} from '@fdw-dnd5/effects';
import { weaponDamage, type Weapon } from '@fdw-dnd5/equipment';
import {
  Pipeline,
  after,
  defineOrders,
  type IMiddlewareContext,
  type Middleware,
  type RunResult,
} from '@fdw-kit/pipeline';
import { rollDice, type Roller } from '@fdw-tgk/dice';
import { Turn, createCursor, leave } from '@fdw-tgk/turn';
import {
  checkCount,
  findWeapon,
  freeHands,
  freshBudget,
  movementLeft,
  statusOf,
} from './combatant.js';
import {
  applyEffect,
  currentSpeed,
  endEffect,
  removeCondition,
  withEffects,
} from './conditions.js';
import {
  createDamage,
  createHealing,
  damagePipeline,
  healingPipeline,
} from './damage.js';
import { registerEffect, type EffectDefinition } from './definitions.js';
import {
  failDeathSave,
  isDying,
  passDeathSave,
  regainHitPoints,
  takeDamage,
} from './hit-points.js';
import { offerInspiration, pay } from './offers.js';
import {
  COMBAT_RULES,
  attackTest,
  combatTest,
  conditionsEffect,
  deathSaveTest,
  initiativeTest,
  weaponReach,
} from './tests.js';
import type {
  Attack,
  AttackRequest,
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
  Spendable,
} from './types.js';

/** The steps of an attack: may it be made, does it hit, what does it do. */
export const attackOrder = defineOrders(['check', 'roll', 'damage']);

/** What the rules do in the phases of a turn, to place an effect around. */
export const startOrder = defineOrders(['refresh', 'saves', 'death-save']);
export const endOrder = defineOrders(['saves', 'expire']);

const actionOrder = defineOrders(['action']);

type Context<C extends CombatState> = IMiddlewareContext<C, CombatRefusal>;
type Result<T> = RunResult<T, CombatRefusal>;

/** A combatant of a fight; throws on an unknown id. */
export function findCombatant(
  { combatants }: Pick<CombatState, 'combatants'>,
  id: string,
): Combatant {
  if (!Object.hasOwn(combatants, id)) {
    throw new Error(`"${id}" is not in the fight`);
  }
  return combatants[id];
}

/** The value of a run, whose refusal becomes that of the current one. */
function valueOf<T>(
  ctx: { refuse(reason: CombatRefusal): never },
  run: Result<T>,
): T {
  return run.status === 'failure' ? ctx.refuse(run.reason) : run.value;
}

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
    /** On the whole state; the attack is in `pending.attack`. */
    readonly attack: Pipeline<C, CombatRefusal>;
  };

  /** How the players answer; without it, nothing optional is used. */
  readonly decide: Decide;
  private readonly registered = new Set<string>();

  constructor(
    readonly roller: Roller,
    { decide = declineAll }: { decide?: Decide } = {},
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
      attack: new Pipeline<C, CombatRefusal>(),
    };
    this.registerAttack();
    this.registerTurn();
  }

  /** Makes the effects of a name act, whoever bears them. */
  register(definition: EffectDefinition<C>): this {
    if (this.registered.has(definition.id)) {
      throw new Error(`"${definition.id}" is already registered`);
    }
    this.registered.add(definition.id);
    registerEffect(this, definition);
    return this;
  }

  /** Forgets a definition; the effects of its name do nothing any more. */
  unregister(id: string): void {
    this.registered.delete(id);
    this.removeBySource(effectSource(id));
  }

  /** Removes what a source registered, in the pipelines and the turn. */
  removeBySource(source: unknown): number {
    const { test, damage, healing, attack } = this.pipelines;
    return (
      test.removeBySource(source) +
      damage.removeBySource(source) +
      healing.removeBySource(source) +
      attack.removeBySource(source) +
      this.turn.removeBySource(source)
    );
  }

  /**
   * Rolls initiative and gives the state of a new fight, with the tests, by
   * descending initiative. Ties go to the higher dexterity, then to the order
   * given. `situations` are by id: a surprised creature has disadvantage.
   * What the effects have left is counted in turns from there.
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

    return {
      state: {
        // Checks that nobody is there twice.
        turn: createCursor(
          rolled.map(({ test, total }) => ({
            id: test.creature,
            initiative: total,
          })),
        ),
        events: [],
        combatants: ready,
        pending: { attack: null, test: null, damage: null, healing: null },
      },
      initiative: rolled.map(({ test }) => test),
    };
  }

  /**
   * Changes a combatant with one of the functions on combatants, and records
   * what follows: it falls, or dies and leaves the turns.
   */
  change(
    ctx: Context<C>,
    id: string,
    fn: (combatant: Combatant) => Combatant,
  ): void {
    const old = findCombatant(ctx.value, id);
    const changed = fn(old);
    if (changed === old) return;
    ctx.update((draft) => {
      const state = draft as CombatState;
      // Field by field, for the journal to say only what changed.
      Object.assign(state.combatants[id], changed);
      if (changed.dead && !old.dead) {
        state.turn = leave(state.turn, id);
        state.events.push({ name: 'combat.died', data: { id } });
      } else if (changed.hitPoints.current === 0 && old.hitPoints.current > 0) {
        state.events.push({ name: 'combat.downed', data: { id } });
      }
    });
  }

  /** Runs a d20 test, such as a saving throw made with `combatTest`. */
  test(ctx: Context<C>, test: CombatTest): Promise<Result<CombatTest>> {
    return this.resolve(ctx, 'test', test, async (child) => {
      const run = await child.run(
        this.pipelines.test,
        ({ pending }) => pending.test as CombatTest,
      );
      if (run.status === 'success') this.settle(child, run.value);
      return run;
    });
  }

  /** Rolls damage and applies it to its target. */
  damage(
    ctx: Context<C>,
    { target, ...request }: DamageRequest,
  ): Promise<Result<Damage>> {
    const { attacker = null } = request;
    const { combatants } = ctx.value;
    // Not everything that deals damage takes part: a trap does not.
    const dealer =
      attacker !== null && Object.hasOwn(combatants, attacker)
        ? combatants[attacker]
        : null;
    const damage = createDamage(
      findCombatant(ctx.value, target),
      request,
      dealer,
    );
    return this.resolve(ctx, 'damage', damage, async (child) => {
      const run = await child.run(
        this.pipelines.damage,
        ({ pending }) => pending.damage as Damage,
      );
      if (run.status === 'failure') return run;
      this.settle(child, run.value);
      const { result, critical } = run.value;
      if (!result) throw new Error('The damage was not resolved');
      if (result.total > 0 && !findCombatant(child.value, target).dead) {
        this.record(child, {
          name: 'combat.damaged',
          data: { id: target, amount: result.total },
        });
        this.change(child, target, (combatant) =>
          takeDamage(combatant, result.total, { critical }),
        );
        this.endOn(child, target, 'takes-damage');
        if (dealer) this.endOn(child, dealer.creature.id, 'deals-damage');
      }
      return run;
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
    const weapon = findWeapon(findCombatant(ctx.value, attacker), id);
    const attack: Attack = {
      request,
      thrown:
        !weapon.ranged &&
        weapon.properties.includes('thrown') &&
        distance > weaponReach(weapon),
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
    const { current, round } = ctx.value.turn;
    const until =
      effect.until && toTurns(effect.until, { id: current ?? id, round });
    this.change(ctx, id, (value) => applyEffect(value, { ...effect, until }));
  }

  /** Ends what an event ends on a combatant: a rest, an attack made… */
  endOn(ctx: Context<C>, id: string, event: EndingEvent): void {
    this.change(ctx, id, (value) =>
      withEffects(value, endEffectsOn(value.effects, event)),
    );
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
  async react(ctx: Context<C>, id: string, source: string): Promise<boolean> {
    if (!statusOf(findCombatant(ctx.value, id)).reaction) return false;
    const question = { creature: id, source };
    if (!(await ask(this.decide, 'reaction', question, ctx.signal))) {
      return false;
    }
    this.pay(ctx, id, 'reaction');
    return true;
  }

  /**
   * Uses an action, a bonus action or a reaction, for what the game does
   * itself: a spell, Hide, Help…
   */
  spend(ctx: Context<C>, id: string, cost: Cost): Promise<Result<C>> {
    return this.act(ctx, 'Spend', async (child) => {
      this.pay(child, id, cost);
    });
  }

  /** The Dash action: the speed once more. */
  dash(ctx: Context<C>, id: string, cost: Cost = 'action'): Promise<Result<C>> {
    return this.act(ctx, 'Dash', async (child) => {
      this.pay(child, id, cost);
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
      this.pay(child, id, cost);
      this.edit(child, id, (combatant) => {
        combatant.dodging = true;
      });
    });
  }

  /**
   * Uses movement, in feet. A difficult terrain costs one more foot for each
   * one, and so does crawling when prone.
   */
  move(
    ctx: Context<C>,
    id: string,
    feet: number,
    { difficult = false }: { difficult?: boolean } = {},
  ): Promise<Result<C>> {
    checkCount('movement', feet);
    return this.act(ctx, 'Move', async (child) => {
      const prone = hasCondition(findCombatant(child.value, id), 'prone');
      this.walk(child, id, feet * (1 + Number(difficult) + Number(prone)));
    });
  }

  /** Stands up from prone, for half of the speed. */
  standUp(ctx: Context<C>, id: string): Promise<Result<C>> {
    return this.act(ctx, 'Stand up', async (child) => {
      const combatant = findCombatant(child.value, id);
      if (!hasCondition(combatant, 'prone')) return;
      const speed = currentSpeed(combatant);
      if (speed === 0) {
        child.refuse({
          code: 'combat.no-movement',
          detail: { needed: 0, left: 0 },
        });
      }
      this.walk(child, id, Math.floor(speed / 2));
      this.change(child, id, (value) => removeCondition(value, 'prone'));
    });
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
   * Resolves something kept in `pending` meanwhile. What was there comes back
   * afterwards: an effect of an attack may start another one.
   */
  private async resolve<K extends keyof CombatState['pending'], T>(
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

  /** Pays what was used up while a roll was being resolved. */
  private settle(ctx: Context<C>, { spent }: Spendable): void {
    for (const spending of spent) {
      this.change(ctx, spending.creature, (value) => pay(value, spending));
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
    for (const { id: effect, source, save } of effects) {
      if (save?.phase !== phase) continue;
      const combatant = findCombatant(ctx.value, id);
      const { ability, difficulty } = save;
      const test = savingThrow(combatant.creature, ability, { difficulty });
      const { result } = valueOf(
        ctx,
        await this.test(ctx, combatTest(combatant, test)),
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

  private checkTurn(ctx: Context<C>, id: string): void {
    if (ctx.value.turn.current !== id) {
      ctx.refuse({ code: 'combat.not-its-turn', detail: { id } });
    }
  }

  private pay(ctx: Context<C>, id: string, cost: Cost): void {
    const { budget } = this.checkAble(ctx, id);
    if (cost !== 'reaction') this.checkTurn(ctx, id);
    if (!budget[cost]) ctx.refuse({ code: 'combat.spent', detail: { cost } });
    this.edit(ctx, id, (combatant) => {
      combatant.budget[cost] = false;
    });
  }

  /** One Attack action pays for all the attacks it gives. */
  private payAttack(ctx: Context<C>, id: string, cost: Cost | null): void {
    const { budget, attacksPerAction } = this.checkAble(ctx, id);
    if (cost === null) return;
    if (cost !== 'action') return this.pay(ctx, id, cost);
    this.checkTurn(ctx, id);
    const more = budget.attacks > 0;
    if (!more) this.pay(ctx, id, cost);
    this.edit(ctx, id, (combatant) => {
      combatant.budget.attacks = more
        ? budget.attacks - 1
        : attacksPerAction - 1;
    });
  }

  private walk(ctx: Context<C>, id: string, needed: number): void {
    const combatant = findCombatant(ctx.value, id);
    if (combatant.dead) ctx.refuse({ code: 'combat.dead', detail: { id } });
    this.checkTurn(ctx, id);
    const left = movementLeft(combatant);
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
    { id, properties }: Weapon,
    twoHands: boolean,
  ): void {
    if (properties.includes('natural')) return;
    const detail = { weapon: id };
    if (!attacker.wielded.includes(id)) {
      ctx.refuse({ code: 'combat.not-wielded', detail });
    }
    // The other hand holds the weapon too, or loads it.
    const both =
      twoHands ||
      properties.includes('two-handed') ||
      properties.includes('ammunition');
    if (both && freeHands(attacker) < 1) {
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
        const { attack, request, attacker, target, weapon } = read(ctx);
        const { cost = 'action', twoHands = false } = request;
        if (target.dead) {
          ctx.refuse({ code: 'combat.dead', detail: { id: request.target } });
        }
        if (
          conditionsOf(attacker).some(
            ({ condition, source: by }) =>
              condition === 'charmed' && by === request.target,
          )
        ) {
          ctx.refuse({
            code: 'combat.charmed',
            detail: { by: request.target },
          });
        }
        this.checkRange(ctx, weapon, attack);
        this.checkHands(ctx, attacker, weapon, twoHands);
        this.payAttack(ctx, request.attacker, cost);

        const shoots = weapon.properties.includes('ammunition');
        const left = Object.hasOwn(attacker.ammunition, weapon.id)
          ? attacker.ammunition[weapon.id]
          : 0;
        if (shoots && left < 1) {
          ctx.refuse({
            code: 'combat.no-ammunition',
            detail: { weapon: weapon.id },
          });
        }
        this.edit(ctx, request.attacker, (combatant) => {
          if (shoots) combatant.ammunition[weapon.id] = left - 1;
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
        const value = valueOf(ctx, await this.test(ctx, test));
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
        const result = attack.test?.result;
        if (result?.success) {
          const run = await this.damage(ctx, {
            target: request.target,
            attacker: request.attacker,
            critical: result.critical,
            parts: [
              weaponDamage(attacker.creature, weapon, {
                ability: attack.test?.ability,
                twoHands:
                  request.twoHands || weapon.properties.includes('two-handed'),
              }),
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
