import { savingThrow } from '@fdw-dnd5/character';
import type { ActiveEffect, Bearer, Until } from '@fdw-dnd5/effects';
import type { Combat } from './combat.js';
import { endEffect } from './conditions.js';
import type { EffectDefinition } from './definitions.js';
import { findCombatant, valueOf, type Context } from './state.js';
import { combatTest } from './tests.js';
import type { CombatState, Damage } from './types.js';

/** The name of the effect on who concentrates. */
export const CONCENTRATION = 'concentration';

const DIFFICULTY = { min: 10, max: 30 };

/** The concentration of a creature; its `data` says `on` what. */
export function concentrationOf({ effects }: Bearer): ActiveEffect | undefined {
  return effects.find(({ id }) => id === CONCENTRATION);
}

/**
 * Whether a creature concentrates on effects of which none is left. One that
 * is not on creatures, as a fog, only ends by itself.
 */
export function holdsNothing(
  { combatants }: Pick<CombatState, 'combatants'>,
  id: string,
): boolean {
  if (!Object.hasOwn(combatants, id)) return false;
  return (
    concentrationOf(combatants[id])?.data['onCreatures'] === true &&
    !Object.values(combatants).some(({ effects }) =>
      effects.some(({ heldBy }) => heldBy === id),
    )
  );
}

/**
 * Makes a creature concentrate `on` something, in place of what it was: a
 * spell, a feature… The effects put with `heldBy` end with it. With
 * `onCreatures`, it also ends with the last of these. `data` is for what asks
 * for it to read.
 */
export function concentrate<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  {
    on,
    until = null,
    onCreatures = false,
    data = {},
  }: {
    on: string;
    until?: Until | null;
    onCreatures?: boolean;
    data?: ActiveEffect['data'];
  },
): void {
  endConcentration(combat, ctx, id);
  combat.apply(ctx, id, {
    id: CONCENTRATION,
    source: id,
    until,
    endsOn: ['incapacitated'],
    data: { ...data, on, onCreatures },
  });
}

/** Ends a concentration, as its creature may at any time, and what it holds. */
export function endConcentration<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
): void {
  combat.change(ctx, id, (value) => endEffect(value, CONCENTRATION));
}

/** The saving throw that damage asks for. */
export function concentrationDefinition<
  C extends CombatState,
>(): EffectDefinition<C> {
  return {
    id: CONCENTRATION,
    onHurt: {
      apply: async (ctx, _effect, combat) => {
        // Whoever is hurt has lost hit points: there is a result.
        const { target, result } = ctx.value.pending.damage as Damage;
        const { total } = result as NonNullable<Damage['result']>;
        const half = Math.floor(total / 2);
        const difficulty = Math.min(
          DIFFICULTY.max,
          Math.max(DIFFICULTY.min, half),
        );
        const combatant = findCombatant(ctx.value, target);
        const save = savingThrow(combatant.creature, 'constitution', {
          difficulty,
        });
        const made = valueOf(
          ctx,
          await combat.test(ctx, combatTest(combatant, save, 'concentration')),
        );
        if (!made.result?.success) endConcentration(combat, ctx, target);
      },
    },
  };
}
