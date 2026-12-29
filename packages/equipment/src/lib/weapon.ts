import {
  abilityBonus,
  type Creature,
  type Situation,
} from '@fdw-dnd5/character';
import { createD20Test, type Ability } from '@fdw-dnd5/core';
import { parseDice } from '@fdw-tgk/dice';
import type { Gear, Weapon, WeaponAttack, WeaponDamage } from './types.js';

/**
 * The ability a weapon is used with: strength, dexterity for a ranged weapon,
 * the better of the two for a finesse weapon.
 */
export function weaponAbility(
  creature: Pick<Creature, 'abilities'>,
  { properties, ranged }: Weapon,
): Ability {
  if (properties.includes('finesse')) {
    const { strength, dexterity } = creature.abilities;
    return dexterity > strength ? 'dexterity' : 'strength';
  }
  return ranged ? 'dexterity' : 'strength';
}

/** The attack roll of a creature with a weapon, for the d20 pipeline. */
export function weaponAttack(
  creature: Creature,
  { training }: Pick<Gear, 'training'>,
  weapon: Weapon,
  {
    ability = weaponAbility(creature, weapon),
    ...situation
  }: Situation & { ability?: Ability } = {},
): WeaponAttack {
  const bonuses = [abilityBonus(creature, ability)];
  if (
    training.weapons.includes(weapon.category) ||
    training.weapons.includes(weapon.id)
  ) {
    bonuses.push({ label: 'proficiency', value: creature.proficiencyBonus });
  }
  if (weapon.bonus)
    bonuses.push({ label: 'magic weapon', value: weapon.bonus });

  return {
    ...createD20Test({
      ...situation,
      kind: 'attack',
      creature: creature.id,
      ability,
      bonuses: [...bonuses, ...(situation.bonuses ?? [])],
    }),
    skill: null,
    weapon,
  };
}

/**
 * The damage of a weapon, not rolled yet: a critical hit or an effect may
 * still change it. Give the ability of the attack if it was not the usual one.
 */
export function weaponDamage(
  creature: Pick<Creature, 'abilities'>,
  weapon: Weapon,
  {
    ability = weaponAbility(creature, weapon),
    twoHands = false,
  }: { ability?: Ability; twoHands?: boolean } = {},
): WeaponDamage {
  const { damage, damageType, versatile, bonus } = weapon;
  const bonuses = [abilityBonus(creature, ability)];
  if (bonus) bonuses.push({ label: 'magic weapon', value: bonus });
  return {
    dice: parseDice(twoHands ? (versatile ?? damage) : damage),
    type: damageType,
    bonuses,
  };
}
