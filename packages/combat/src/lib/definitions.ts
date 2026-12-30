import { d20Order } from '@fdw-dnd5/core';
import {
  effectMiddleware,
  type ActiveEffect,
  type EffectName,
} from '@fdw-dnd5/effects';
import {
  after,
  before,
  type IMiddlewareContext,
  type Order,
  type Pipeline,
} from '@fdw-kit/pipeline';
import { attackOrder, endOrder, startOrder, type Combat } from './combat.js';
import { damageOrder, healingOrder } from './damage.js';
import { findCombatant } from './state.js';
import type {
  Attack,
  CombatRefusal,
  CombatState,
  CombatTest,
  Damage,
  Healing,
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
 * What an effect does to its bearer, moment by moment. It is code, registered
 * once with `Combat.register`; the state only holds the name of the effect.
 */
export interface EffectDefinition<
  C extends CombatState = CombatState,
> extends EffectName {
  /** The bearer rolls a d20 test; before the roll. */
  onTest?: EffectHook<CombatTest, C>;
  /** An attack is rolled against the bearer; before the roll. */
  onTargeted?: EffectHook<CombatTest, C>;
  /** The bearer deals damage, unless it is `fixed`; before the roll. */
  onDamageDealt?: EffectHook<Damage, C>;
  /** The bearer takes damage; before it is resolved. */
  onDamageTaken?: EffectHook<Damage, C>;
  /** The bearer is healed; before the roll. */
  onHealed?: EffectHook<Healing, C>;
  /** The bearer attacks; on the state, before the roll. */
  onAttack?: EffectHook<C, C>;
  /** The bearer is attacked; on the state, before the damage. */
  onAttacked?: EffectHook<C, C>;
  /** The turn of the bearer starts, its actions back. */
  onTurnStart?: EffectHook<C, C>;
  /** The turn of the bearer ends, before the saving throws. */
  onTurnEnd?: EffectHook<C, C>;
}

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
  const fighter = (side: 'attacker' | 'target') => (state: Readonly<C>) => {
    const { request } = state.pending.attack as Attack;
    return findCombatant(state, request[side]).effects;
  };
  const current = (state: Readonly<C>) =>
    findCombatant(state, state.turn.current as string).effects;

  const { onTest, onTargeted, onHealed } = definition;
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
  on(
    pipelines.healing,
    onHealed,
    before(healingOrder.roll),
    ({ bearer }) => bearer.effects,
  );
  on(
    pipelines.attack,
    definition.onAttack,
    before(attackOrder.roll),
    fighter('attacker'),
  );
  on(
    pipelines.attack,
    definition.onAttacked,
    before(attackOrder.damage),
    fighter('target'),
  );
  on(turn.start, definition.onTurnStart, after(startOrder.refresh), current);
  on(turn.end, definition.onTurnEnd, before(endOrder.saves), current);
}
