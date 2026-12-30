import type { SheetTest } from '@fdw-dnd5/character';
import type { Ability, Bonus, DamageType } from '@fdw-dnd5/core';
import type { Dice } from '@fdw-tgk/dice';

export type { DamageType } from '@fdw-dnd5/core';

/**
 * Everyone is proficient with an unarmed strike; an improvised weapon needs a
 * training of its own.
 */
export type WeaponCategory = 'simple' | 'martial' | 'improvised' | 'unarmed';

export type WeaponProperty =
  | 'ammunition'
  | 'finesse'
  | 'heavy'
  | 'light'
  | 'loading'
  /** One hand is enough for this two-handed weapon when riding: a lance. */
  | 'mounted'
  /** Part of the body, as a bite: it takes no hand. */
  | 'natural'
  | 'reach'
  | 'thrown'
  | 'two-handed';

/** What a weapon also does, for those who know how to use it. */
export type Mastery =
  'cleave' | 'graze' | 'nick' | 'push' | 'sap' | 'slow' | 'topple' | 'vex';

export interface Weapon {
  /** The kind of weapon (`longsword`), which a training may name. */
  id: string;
  category: WeaponCategory;
  /** Made for shooting. A thrown axe is not: it is a melee weapon. */
  ranged: boolean;
  /** In the notation of the dice: `1d8`, or `1` for a fixed amount. */
  damage: string;
  damageType: DamageType;
  properties: WeaponProperty[];
  /** The damage with two hands, for a versatile weapon. */
  versatile?: string;
  /** In feet, for what is shot or thrown. */
  range?: { normal: number; long: number };
  mastery?: Mastery;
  /** The id of the item it shoots: `arrow`. */
  ammunition?: string;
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
  /** The strength below which it slows down who wears it. */
  strength?: number;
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
    /** The ids of the weapons whose mastery it can use. */
    masteries?: string[];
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
