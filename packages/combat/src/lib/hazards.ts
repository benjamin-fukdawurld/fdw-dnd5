import { abilityModifier } from '@fdw-dnd5/core';
import { ROUND, type ActiveEffect } from '@fdw-dnd5/effects';
import type { Combat } from './combat.js';
import { applyEffect, endEffect, exhaust } from './conditions.js';
import type { EffectDefinition } from './definitions.js';
import { findCombatant, valueOf, type Context, type Result } from './state.js';
import type { CombatState, Combatant, Cost } from './types.js';

/** The names of the hazards of the rules that last on a creature. */
export const HAZARDS = {
  burning: 'burning',
  breathless: 'breathless',
} as const;

const FIRE = '1d4';
/** A creature always holds its breath for 30 seconds. */
const SHORTEST_BREATH = 30 / ROUND;
const MINUTE = 60 / ROUND;

const effectOf = ({ effects }: Combatant, id: string) =>
  effects.find((effect) => effect.id === id);

/** What the fire and the lack of air do, turn after turn. */
export function hazardDefinitions<
  C extends CombatState,
>(): EffectDefinition<C>[] {
  return [
    {
      id: HAZARDS.burning,
      onTurnStart: {
        apply: async (ctx, { id: burning }, combat) => {
          const id = ctx.value.turn.current as string;
          if (findCombatant(ctx.value, id).underwater) {
            combat.change(ctx, id, (value) => endEffect(value, burning));
            return;
          }
          const parts = [{ dice: FIRE, type: 'fire' as const }];
          valueOf(ctx, await combat.damage(ctx, { target: id, parts }));
        },
      },
    },
    {
      id: HAZARDS.breathless,
      onTurnEnd: {
        apply: (ctx, effect, combat) => {
          const id = ctx.value.turn.current as string;
          combat.change(ctx, id, (value) => gasp(value, effect));
        },
      },
    },
  ];
}

/** One more round without air: of breath, or of suffocation. */
function gasp(combatant: Combatant, effect: ActiveEffect): Combatant {
  const [rounds, levels] = [effect.data['rounds'], effect.data['levels']].map(
    Number,
  );
  if (rounds > 0) return withoutAir(combatant, effect, rounds - 1, levels);
  return withoutAir(exhaust(combatant), effect, 0, levels + 1);
}

function withoutAir(
  combatant: Combatant,
  { id, source }: Pick<ActiveEffect, 'id' | 'source'>,
  rounds: number,
  levels: number,
): Combatant {
  return applyEffect(combatant, {
    id,
    source,
    modifiers: { exhaustion: levels },
    data: { rounds, levels },
  });
}

/** Sets a creature on fire, unless it is underwater; whether it burns. */
export function ignite<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  source: string | null = null,
): boolean {
  const { dead, underwater } = findCombatant(ctx.value, id);
  if (dead || underwater) return false;
  combat.apply(ctx, id, { id: HAZARDS.burning, source });
  return true;
}

/**
 * Rolls on the ground, prone, to put out the fire on itself. A fire that is
 * doused goes out with `endEffect`; one under water, by itself.
 */
export function extinguish<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  { cost = 'action' }: { cost?: Cost } = {},
): Promise<Result<void>> {
  return combat.action(ctx, 'Extinguish', async (child) => {
    valueOf(child, await combat.spend(child, id, cost));
    if (!effectOf(findCombatant(child.value, id), HAZARDS.burning)) {
      child.refuse({ code: 'combat.no-effect', detail: { id } });
    }
    await combat.knockProne(child, id);
    combat.change(child, id, (value) => endEffect(value, HAZARDS.burning));
  });
}

/** How long a creature holds its breath, in rounds. */
export function breathRounds({ creature }: Combatant): number {
  const { constitution } = creature.abilities;
  return Math.max(
    SHORTEST_BREATH,
    (1 + abilityModifier(constitution)) * MINUTE,
  );
}

/**
 * Takes the air away from a creature. It holds its breath, unless it is
 * `choking`; then each of its turns ends with a level of exhaustion.
 */
export function stopBreathing<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  { choking = false }: { choking?: boolean } = {},
): void {
  combat.change(ctx, id, (value) => {
    const { breathless } = HAZARDS;
    const effect = effectOf(value, breathless);
    if (value.dead || (effect && !choking)) return value;
    const levels = Number(effect?.data['levels'] ?? 0);
    const rounds = choking ? 0 : breathRounds(value);
    return withoutAir(value, { id: breathless, source: null }, rounds, levels);
  });
}

/** Gives the air back, and removes the exhaustion that its lack gave. */
export function breatheAgain<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
): void {
  combat.change(ctx, id, (value) => {
    const effect = effectOf(value, HAZARDS.breathless);
    if (!effect || value.dead) return value;
    const levels = Number(effect.data['levels']);
    return exhaust(endEffect(value, HAZARDS.breathless), -levels);
  });
}
