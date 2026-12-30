import { sizeOf, type Creature, type Size } from '@fdw-dnd5/character';
import type { Combat } from './combat.js';
import { applyEffect, endEffect, exhaust, formOf } from './conditions.js';
import { findCombatant, valueOf, type Context, type Result } from './state.js';
import type { CombatState, CombatTest, Combatant } from './types.js';

/** Per day, by size: the pounds of food, and the gallons of water. */
export const DAILY_NEEDS: Readonly<Record<Size, number>> = {
  tiny: 0.25,
  small: 1,
  medium: 1,
  large: 4,
  huge: 16,
  gargantuan: 64,
};

/** The names of what remains of the days without enough. */
export const SHORTAGES = {
  dehydrated: 'dehydrated',
  malnourished: 'malnourished',
} as const;

const HUNGER_DIFFICULTY = 10;
/** The days without any food before it tells. */
const FASTING = 5;

/** The pounds of food that a creature needs per day; as many gallons. */
export function dailyNeed(creature: Pick<Creature, 'size'>): number {
  return DAILY_NEEDS[sizeOf(creature)];
}

const countIn = (
  { effects }: Combatant,
  shortage: string,
  name: 'levels' | 'days',
) => Number(effects.find(({ id }) => id === shortage)?.data[name] ?? 0);

/** Notes the days without food, and the levels that only a meal lets go. */
function lacking(
  combatant: Combatant,
  shortage: string,
  { gained, days = 0 }: { gained: number; days?: number },
): Combatant {
  const levels = countIn(combatant, shortage, 'levels') + gained;
  const affected = applyEffect(combatant, {
    id: shortage,
    modifiers: { exhaustion: levels },
    data: { levels, days },
  });
  return gained > 0 ? exhaust(affected, gained) : affected;
}

/**
 * Counts what a creature ate, in pounds, and drank, in gallons, at the end of
 * a day. Less than half of its need of water costs a level of exhaustion; less
 * than half of its need of food asks for the saving throw given back, if it
 * ate at all. Without any food, the levels come from the fifth day on. They
 * stay until a day with all that it needs.
 */
export function endDay<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  { food, water }: { food: number; water: number },
): Promise<Result<CombatTest | null>> {
  for (const [name, amount] of Object.entries({ food, water })) {
    if (!(amount >= 0)) throw new Error(`Invalid ${name}: ${amount}`);
  }
  const { dehydrated, malnourished } = SHORTAGES;
  return combat.action(ctx, 'End of the day', async (child) => {
    const combatant = findCombatant(child.value, id);
    if (combatant.dead) return null;
    const need = dailyNeed(formOf(combatant));

    if (water >= need) {
      combat.change(child, id, (value) => endEffect(value, dehydrated));
    } else if (water < need / 2) {
      combat.change(child, id, (value) =>
        lacking(value, dehydrated, { gained: 1 }),
      );
    }

    if (food >= need) {
      combat.change(child, id, (value) => endEffect(value, malnourished));
      return null;
    }
    if (food === 0) {
      combat.change(child, id, (value) => {
        const days = countIn(value, malnourished, 'days') + 1;
        const gained = days >= FASTING ? 1 : 0;
        return value.dead
          ? value
          : lacking(value, malnourished, { gained, days });
      });
      return null;
    }
    const starves = food < need / 2 && !findCombatant(child.value, id).dead;
    const save = starves
      ? valueOf(
          child,
          await combat.save(child, id, {
            ability: 'constitution',
            difficulty: HUNGER_DIFFICULTY,
          }),
        )
      : null;
    const gained = save && !save.result?.success ? 1 : 0;
    combat.change(child, id, (value) =>
      gained > 0 || countIn(value, malnourished, 'levels') > 0
        ? lacking(value, malnourished, { gained })
        : endEffect(value, malnourished),
    );
    return save;
  });
}
