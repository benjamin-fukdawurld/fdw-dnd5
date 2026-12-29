import type { SheetTest } from '@fdw-dnd5/character';
import type { Ability, Bonus } from '@fdw-dnd5/core';
import type { Dice } from '@fdw-tgk/dice';

export type DamageType =
  | 'acid'
  | 'bludgeoning'
  | 'cold'
  | 'fire'
  | 'force'
  | 'lightning'
  | 'necrotic'
  | 'piercing'
  | 'poison'
  | 'psychic'
  | 'radiant'
  | 'slashing'
  | 'thunder';

export type WeaponCategory = 'simple' | 'martial';

export type WeaponProperty =
  | 'ammunition'
  | 'finesse'
  | 'heavy'
  | 'light'
  | 'loading'
  /** Part of the body, as a bite: it takes no hand. */
  | 'natural'
  | 'reach'
  | 'thrown'
  | 'two-handed';

export interface Weapon {
  /** The kind of weapon (`longsword`), which a training may name. */
  id: string;
  category: WeaponCategory;
  /** Made for shooting. A thrown axe is not: it is a melee weapon. */
  ranged: boolean;
  /** In the notation of the dice: `1d8`. */
  damage: string;
  damageType: DamageType;
  properties: WeaponProperty[];
  /** The damage with two hands, for a versatile weapon. */
  versatile?: string;
  /** In feet, for what is shot or thrown. */
  range?: { normal: number; long: number };
  /** Of a magic weapon: added to the attack and to the damage. */
  bonus?: number;
}

export type ArmorCategory = 'light' | 'medium' | 'heavy';

export interface Armor {
  id: string;
  category: ArmorCategory;
  /** The armor class before dexterity. */
  base: number;
  /** Too noisy to hide in. */
  noisy?: boolean;
  /** Of a magic armor. */
  bonus?: number;
}

export interface Shield {
  id: string;
  /** 2, or more for a magic one. */
  bonus: number;
}

/** What a creature carries at hand, and knows how to use. Plain data. */
export interface Gear {
  armor: Armor | null;
  shield: Shield | null;
  weapons: Weapon[];
  training: {
    armor: (ArmorCategory | 'shield')[];
    /** Categories, or ids of weapons. */
    weapons: string[];
  };
  /** The armor class without armor: the base, and the abilities added. */
  unarmored: { base: number; abilities: Ability[] };
}

export interface ArmorClass {
  total: number;
  /** Where the total comes from, the base first. */
  parts: Bonus[];
}

/** An attack roll made with a weapon. */
export interface WeaponAttack extends SheetTest {
  weapon: Weapon;
}

/** The damage to roll if an attack hits. */
export interface WeaponDamage {
  dice: Dice;
  type: DamageType;
  bonuses: Bonus[];
}
