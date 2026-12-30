import type { SheetTest } from '@fdw-dnd5/character';
import { d20Order } from '@fdw-dnd5/core';
import { before, type MiddlewareConfig, type Refusal } from '@fdw-kit/pipeline';
import { parseDice } from '@fdw-tgk/dice';
import type { Gear } from './types.js';

function checkInteger(name: string, value: number): void {
  if (!Number.isInteger(value)) throw new Error(`Invalid ${name}: ${value}`);
}

/** Gear with a default for what is left out, checked. */
export function createGear(gear: Partial<Gear> = {}): Gear {
  const {
    armor = null,
    shield = null,
    weapons = [],
    training = { armor: [], weapons: [] },
    unarmored = { base: 10, abilities: ['dexterity'] },
  } = gear;

  for (const { id, damage, versatile, bonus = 0 } of weapons) {
    parseDice(damage);
    if (versatile !== undefined) parseDice(versatile);
    checkInteger(`bonus of ${id}`, bonus);
  }
  if (armor) {
    checkInteger(`armor class of ${armor.id}`, armor.base);
    checkInteger(`bonus of ${armor.id}`, armor.bonus ?? 0);
    checkInteger(`strength of ${armor.id}`, armor.strength ?? 0);
  }
  if (shield) checkInteger(`bonus of ${shield.id}`, shield.bonus);
  checkInteger('armor class without armor', unarmored.base);

  return { armor, shield, weapons, training, unarmored };
}

/** The source of the effect of the gear of a creature, to remove it. */
export function gearSource(creature: string): string {
  return `gear:${creature}`;
}

/**
 * What the armor of a creature costs it, as a middleware of the d20 pipeline:
 * disadvantage on strength and dexterity without the training, and on stealth
 * in a noisy armor. To be registered again when the armor changes.
 */
export function gearEffect<
  C extends SheetTest = SheetTest,
  R extends Refusal = never,
>(
  creature: string,
  { armor, training }: Pick<Gear, 'armor' | 'training'>,
): MiddlewareConfig<C, R> {
  return {
    label: 'Armor',
    source: gearSource(creature),
    order: before(d20Order.roll),
    middleware: async (ctx) => {
      const { creature: roller, ability, skill } = ctx.value;
      if (armor && roller === creature) {
        const reasons: string[] = [];
        if (
          !training.armor.includes(armor.category) &&
          (ability === 'strength' || ability === 'dexterity')
        ) {
          reasons.push(`untrained in ${armor.category} armor`);
        }
        if (armor.noisy && skill === 'stealth') reasons.push(armor.id);
        if (reasons.length > 0) {
          ctx.update((draft) => {
            (draft as SheetTest).disadvantage.push(...reasons);
          });
        }
      }
      await ctx.next();
    },
  };
}
