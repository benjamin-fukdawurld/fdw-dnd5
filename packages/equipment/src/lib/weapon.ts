import {
  abilityBonus,
  type Creature,
  type Situation,
} from '@fdw-dnd5/character';
import { createD20Test, type Ability } from '@fdw-dnd5/core';
import { parseDice } from '@fdw-tgk/dice';
import type {
  DamageType,
  Gear,
  Mastery,
  Weapon,
  WeaponAttack,
  WeaponDamage,
} from './types.js';

/** The strength, or the dexterity to shoot, that a heavy weapon asks for. */
const HEAVY_SCORE = 13;

/** What every creature can hit with. */
export const UNARMED_STRIKE: Readonly<Weapon> = {
  id: 'unarmed-strike',
  category: 'unarmed',
  ranged: false,
  damage: '1',
  damageType: 'bludgeoning',
  properties: ['natural'],
};

/**
 * An object used as a weapon, in hand or thrown. One close to a real weapon, as
 * a table leg to a club, may be given as that weapon instead.
 */
export function improvisedWeapon(
  id: string,
  damageType: DamageType,
  more: Partial<Omit<Weapon, 'id' | 'damageType' | 'category'>> = {},
): Weapon {
  return {
    id,
    category: 'improvised',
    ranged: false,
    damage: '1d4',
    damageType,
    properties: ['thrown'],
    range: { normal: 20, long: 60 },
    ...more,
  };
}

/** The mastery of a weapon, for a creature trained to use it. */
export function weaponMastery(
  { training }: Pick<Gear, 'training'>,
  { id, mastery }: Weapon,
): Mastery | null {
  return (mastery && training.masteries?.includes(id) && mastery) || null;
}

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
    weapon.category === 'unarmed' ||
    training.weapons.includes(weapon.category) ||
    training.weapons.includes(weapon.id)
  ) {
    bonuses.push({ label: 'proficiency', value: creature.proficiencyBonus });
  }
  if (weapon.bonus)
    bonuses.push({ label: 'magic weapon', value: weapon.bonus });

  const { strength, dexterity } = creature.abilities;
  const tooHeavy =
    weapon.properties.includes('heavy') &&
    (weapon.ranged ? dexterity : strength) < HEAVY_SCORE;

  return {
    ...createD20Test({
      ...situation,
      kind: 'attack',
      creature: creature.id,
      ability,
      bonuses: [...bonuses, ...(situation.bonuses ?? [])],
      disadvantage: [
        ...(situation.disadvantage ?? []),
        ...(tooHeavy ? ['heavy weapon'] : []),
      ],
    }),
    skill: null,
    weapon,
  };
}

/**
 * The damage of a weapon, not rolled yet: a critical hit or an effect may
 * still change it. Give the ability of the attack if it was not the usual one.
 * An `extra` attack, with a second light weapon or by a Cleave, only counts the
 * ability when it lowers the damage. A fixed amount never does, except that of
 * an unarmed strike.
 */
export function weaponDamage(
  creature: Pick<Creature, 'abilities'>,
  weapon: Weapon,
  {
    ability = weaponAbility(creature, weapon),
    twoHands = false,
    extra = false,
  }: { ability?: Ability; twoHands?: boolean; extra?: boolean } = {},
): WeaponDamage {
  const { category, damage, damageType, versatile, bonus } = weapon;
  const dice = parseDice(twoHands ? (versatile ?? damage) : damage);
  const own = abilityBonus(creature, ability);
  const fixed = dice.count === 0 && category !== 'unarmed';
  const bonuses = fixed || (extra && own.value >= 0) ? [] : [own];
  if (bonus) bonuses.push({ label: 'magic weapon', value: bonus });
  return {
    dice,
    type: damageType,
    bonuses,
  };
}
