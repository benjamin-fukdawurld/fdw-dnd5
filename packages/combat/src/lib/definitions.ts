import type { Sheet } from '@fdw-dnd5/character';
import { d20Order } from '@fdw-dnd5/core';
import {
  activeEffects,
  effectMiddleware,
  applyingEffects,
  effectSource,
  type ActiveEffect,
  type EffectInput,
  type EffectName,
  type Resource,
} from '@fdw-dnd5/effects';
import {
  after,
  before,
  type IMiddlewareContext,
  type Order,
  type Pipeline,
} from '@fdw-kit/pipeline';
import {
  aimOrder,
  attackOrder,
  attackedOrder,
  endOrder,
  hurtOrder,
  startOrder,
  type Combat,
} from './combat.js';
import { damageOrder, healingOrder } from './damage.js';
import { findCombatant } from './state.js';
import type {
  Aim,
  Attack,
  CombatRefusal,
  CombatState,
  CombatTest,
  Damage,
  Healing,
  Witness,
} from './types.js';

/** What an effect does at one moment. */
export interface EffectHook<V, C extends CombatState = CombatState> {
  /** Around the steps of the pipeline; a default for each moment. */
  order?: Order;
  apply(
    ctx: IMiddlewareContext<V, CombatRefusal>,
    effect: ActiveEffect,
    combat: Combat<C>,
  ): void | Promise<void>;
}

/**
 * What an effect does to its bearer, `id`, when the game tells it of an event
 * with `Combat.happen`.
 */
export type EventHook<C extends CombatState = CombatState> = (
  ctx: IMiddlewareContext<C, CombatRefusal>,
  effect: ActiveEffect,
  combat: Combat<C>,
  id: string,
) => void | Promise<void>;

/** What an effect does to the test of someone, whoever it is. */
export interface WitnessHook<C extends CombatState = CombatState> {
  order?: Order;
  apply(
    ctx: IMiddlewareContext<CombatTest, CombatRefusal>,
    effect: ActiveEffect,
    combat: Combat<C>,
    witness: Witness,
  ): void | Promise<void>;
}

/**
 * What an effect does to its bearer, moment by moment. It is code, registered
 * once with `Combat.register`; the state only holds the name of the effect.
 */
export interface EffectDefinition<
  C extends CombatState = CombatState,
> extends EffectName {
  /**
   * The bearer is about to be the target of an attack roll or of a harmful
   * spell; on the state, with `pending.aim`, which may be `lost`.
   */
  onAimed?: EffectHook<C, C>;
  /** The bearer rolls a d20 test; before the roll. */
  onTest?: EffectHook<CombatTest, C>;
  /** An attack is rolled against the bearer; before the roll. */
  onTargeted?: EffectHook<CombatTest, C>;
  /**
   * Someone has rolled a d20 test, the bearer included; before it is applied,
   * with the result in it.
   */
  onWitnessed?: WitnessHook<C>;
  /** The bearer deals damage, unless it is `fixed`; before the roll. */
  onDamageDealt?: EffectHook<Damage, C>;
  /** The bearer takes damage; before it is resolved. */
  onDamageTaken?: EffectHook<Damage, C>;
  /** The bearer has lost hit points; on the state, with `pending.damage`. */
  onHurt?: EffectHook<C, C>;
  /** The bearer is healed; before the roll. */
  onHealed?: EffectHook<Healing, C>;
  /** The bearer attacks; on the state, before the roll. */
  onAttack?: EffectHook<C, C>;
  /**
   * An attack was rolled against the bearer, with a weapon or a spell; on the
   * state, before the damage. The roll is in `pending.test`: what it becomes
   * there counts.
   */
  onAttacked?: EffectHook<C, C>;
  /** The turn of the bearer starts, its actions back. */
  onTurnStart?: EffectHook<C, C>;
  /** The turn of who put it on the bearer, `id`, starts. */
  onSourceTurnStart?: EventHook<C>;
  /** The turn of the bearer ends, before the saving throws. */
  onTurnEnd?: EffectHook<C, C>;
  /** By name of the event: a rest, the dawn, what the game adds. */
  onEvent?: Readonly<Record<string, EventHook<C>>>;
}

/**
 * What a feature or a feat of a sheet does in a fight. `combatantOf` puts its
 * effect and its resource on the combatant, both of its name; the `traits` of
 * `Combat` register its definition.
 */
export interface Trait {
  /** What is always there; none for a feature that is only used. */
  effect?(sheet: Sheet): Omit<EffectInput, 'id' | 'source' | 'until'>;
  /** Its uses. */
  resource?(sheet: Sheet): Pick<Resource, 'max'> & Partial<Resource>;
  definition?: Omit<EffectDefinition, 'id'>;
}

/** By the name that the sheet has in its `features` or its `feats`. */
export type Traits = Readonly<Record<string, Trait>>;

/** Registers the middlewares of a definition, for each moment it has. */
export function registerEffect<C extends CombatState>(
  combat: Combat<C>,
  definition: EffectDefinition<C>,
): void {
  const { pipelines, turn } = combat;

  const on = <V>(
    pipeline: Pipeline<V, CombatRefusal>,
    hook: EffectHook<V, C> | undefined,
    order: Order,
    read: (value: Readonly<V>) => readonly ActiveEffect[],
  ) => {
    if (!hook) return;
    pipeline.use(
      effectMiddleware<V, CombatRefusal>(definition, {
        order: hook.order ?? order,
        read,
        apply: (ctx, effect) => hook.apply(ctx, effect, combat),
      }),
    );
  };
  const striker = (state: Readonly<C>) => {
    const { request } = state.pending.attack as Attack;
    return findCombatant(state, request.attacker).effects;
  };
  const current = (state: Readonly<C>) =>
    findCombatant(state, state.turn.current as string).effects;

  const { onTest, onTargeted, onHealed } = definition;
  on(pipelines.aim, definition.onAimed, aimOrder.ward, (state) => {
    const { target } = state.pending.aim as Aim;
    return findCombatant(state, target).effects;
  });
  on(
    pipelines.test,
    onTest,
    before(d20Order.roll),
    ({ roller }) => roller.effects,
  );
  on(
    pipelines.test,
    onTargeted,
    before(d20Order.roll),
    ({ target }) => target?.effects ?? [],
  );
  on(
    pipelines.damage,
    definition.onDamageDealt,
    before(damageOrder.roll),
    ({ bearers, fixed }) => (!fixed && bearers.attacker?.effects) || [],
  );
  on(
    pipelines.damage,
    definition.onDamageTaken,
    before(damageOrder.resolve),
    ({ bearers }) => bearers.target.effects,
  );
  on(pipelines.hurt, definition.onHurt, hurtOrder.react, (state) => {
    const { target } = state.pending.damage as Damage;
    const { dead, effects } = findCombatant(state, target);
    return dead ? [] : effects;
  });
  on(
    pipelines.healing,
    onHealed,
    before(healingOrder.roll),
    ({ bearer }) => bearer.effects,
  );
  on(pipelines.attack, definition.onAttack, before(attackOrder.roll), striker);
  on(
    pipelines.attacked,
    definition.onAttacked,
    before(attackedOrder.react),
    (state) => {
      const { target } = state.pending.test as CombatTest;
      return findCombatant(state, target?.id as string).effects;
    },
  );
  const { id, bySource, onWitnessed } = definition;
  if (onWitnessed) {
    pipelines.test.use({
      label: id,
      source: effectSource(id),
      order: onWitnessed.order ?? after(d20Order.resolve),
      middleware: async (ctx) => {
        for (const witness of ctx.value.witnesses) {
          const named = activeEffects(witness.effects).filter(
            (effect) => effect.id === id,
          );
          for (const effect of applyingEffects(named, { bySource })) {
            await onWitnessed.apply(ctx, effect, combat, witness);
          }
        }
        await ctx.next();
      },
    });
  }
  const { onSourceTurnStart } = definition;
  if (onSourceTurnStart) {
    turn.start.use({
      label: id,
      source: effectSource(id),
      order: after(startOrder.refresh),
      middleware: async (ctx) => {
        for (const bearer of Object.keys(ctx.value.combatants)) {
          const { effects, dead } = findCombatant(ctx.value, bearer);
          const mine = activeEffects(effects).filter(
            (one) => one.id === id && one.source === ctx.value.turn.current,
          );
          if (dead) continue;
          for (const effect of mine) {
            await onSourceTurnStart(ctx, effect, combat, bearer);
          }
        }
        await ctx.next();
      },
    });
  }
  on(turn.start, definition.onTurnStart, after(startOrder.refresh), current);
  on(turn.end, definition.onTurnEnd, before(endOrder.saves), current);
}
