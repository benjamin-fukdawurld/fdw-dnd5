import { abilityBonus, type Creature } from '@fdw-dnd5/character';
import type { Bonus } from '@fdw-dnd5/core';
import type { Armor, ArmorCategory, ArmorClass, Gear } from './types.js';

const MEDIUM_DEXTERITY = 2;
const HEAVY_BURDEN = 10;

/**
 * How long it takes to put on or to take off an armor, in minutes. A shield
 * takes the Utilize action.
 */
export const ARMOR_MINUTES: Readonly<
  Record<ArmorCategory, { don: number; doff: number }>
> = {
  light: { don: 1, doff: 1 },
  medium: { don: 5, doff: 1 },
  heavy: { don: 10, doff: 5 },
};

/** The minutes to go from an armor to another, or to none. */
export function changeMinutes(from: Armor | null, to: Armor | null): number {
  return (
    (from ? ARMOR_MINUTES[from.category].doff : 0) +
    (to ? ARMOR_MINUTES[to.category].don : 0)
  );
}

/** What an armor too heavy for its wearer takes from its speed, in feet. */
export function armorBurden(
  { abilities }: Pick<Creature, 'abilities'>,
  { armor }: Pick<Gear, 'armor'>,
): number {
  return armor && abilities.strength < (armor.strength ?? 0) ? HEAVY_BURDEN : 0;
}

function armorParts(
  creature: Pick<Creature, 'abilities'>,
  { armor, unarmored }: Gear,
): Bonus[] {
  if (!armor) {
    return [
      { label: 'unarmored', value: unarmored.base },
      ...unarmored.abilities.map((ability) => abilityBonus(creature, ability)),
    ];
  }

  const parts: Bonus[] = [{ label: armor.id, value: armor.base }];
  if (armor.category !== 'heavy') {
    const { label, value } = abilityBonus(creature, 'dexterity');
    parts.push({
      label,
      value:
        armor.category === 'medium' ? Math.min(value, MEDIUM_DEXTERITY) : value,
    });
  }
  if (armor.bonus) parts.push({ label: 'magic armor', value: armor.bonus });
  return parts;
}

/**
 * The armor class, and what it is made of. A shield only counts with the
 * training for it.
 */
export function armorClass(
  creature: Pick<Creature, 'abilities'>,
  gear: Gear,
): ArmorClass {
  const parts = armorParts(creature, gear);
  if (gear.shield && gear.training.armor.includes('shield')) {
    parts.push({ label: gear.shield.id, value: gear.shield.bonus });
  }
  return { total: parts.reduce((sum, { value }) => sum + value, 0), parts };
}
