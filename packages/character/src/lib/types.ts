import type { Ability, AbilityScores, D20Test } from '@fdw-dnd5/core';
import type { Size } from './size.js';
import type { Skill, SkillTraining } from './skills.js';

/** What lets a creature perceive beyond the usual sight. */
export type Sense = 'blindsight' | 'darkvision' | 'tremorsense' | 'truesight';

/** How far each sense goes, in feet. */
export type Senses = Partial<Record<Sense, number>>;

/** What a character and a monster have in common. Plain data. */
export interface Creature {
  id: string;
  abilities: AbilityScores;
  proficiencyBonus: number;
  /** The saving throws it is proficient in. */
  saves: Ability[];
  skills: Partial<Record<Skill, SkillTraining>>;
  /** Humanoid by default. */
  type?: CreatureType;
  /** Medium by default. */
  size?: Size;
  /** None by default. */
  senses?: Senses;
  /** The ids of the tools it is proficient with. */
  tools?: string[];
  languages?: string[];
  /** How many sizes larger it counts as to carry things; 0 by default. */
  carrySizes?: number;
  /** What it casts spells with: one for each class or trait that gives some. */
  spellcasting?: Spellcasting[];
}

/** The spells that a class, a feat or a trait gives, by id. Plain data. */
export interface Spellcasting {
  /** The id of what gives them: `wizard`, `magic-initiate`… */
  id: string;
  ability: Ability;
  cantrips: string[];
  /** Those of level 1 and more, ready to be cast. */
  prepared: string[];
  /** Those of its spellbook, which it may cast as rituals unprepared. */
  book?: string[];
  /**
   * What stands for the materials of a spell, when it has one: `pouch` or the
   * id of a focus, taken in a free hand; `worn` for a focus that needs none; or
   * the id of the weapon or of the shield that is also the focus.
   */
  focus?: string;
  /** The resource that a casting without a slot uses, by spell. */
  free?: Record<string, string>;
  /** What its cantrips count as its level, for a creature without classes. */
  level?: number;
}

/** What a creature is, for what only harms or spares some kinds. */
export type CreatureType =
  | 'aberration'
  | 'beast'
  | 'celestial'
  | 'construct'
  | 'dragon'
  | 'elemental'
  | 'fey'
  | 'fiend'
  | 'giant'
  | 'humanoid'
  | 'monstrosity'
  | 'ooze'
  | 'plant'
  | 'undead';

export type HitDie = 6 | 8 | 10 | 12;

export interface ClassLevel {
  name: string;
  hitDie: HitDie;
  level: number;
  /**
   * What the hit die gave, by level in this class; the fixed value for the
   * levels left out.
   */
  rolls?: Record<number, number>;
}

/** A creature that gains levels. */
export interface Character extends Creature {
  /** The one taken at level 1 comes first. */
  classes: ClassLevel[];
  /** Added at each level, as by the toughness of a dwarf. */
  hitPointsPerLevel?: number;
}

/** What a character starts from: its proficiency bonus is worked out. */
export type CharacterInput = Pick<Character, 'id' | 'abilities' | 'classes'> &
  Partial<
    Pick<
      Character,
      | 'saves'
      | 'skills'
      | 'size'
      | 'senses'
      | 'tools'
      | 'languages'
      | 'carrySizes'
      | 'spellcasting'
      | 'hitPointsPerLevel'
    >
  >;

/** A d20 test that comes from a sheet. */
export interface SheetTest extends D20Test {
  /** `null` when no skill is involved. */
  skill: Skill | null;
  /** The id of the tool used, if any. */
  tool?: string;
}

/** What the situation brings to a test; its bonuses add to the sheet's. */
export type Situation = Partial<
  Pick<
    D20Test,
    | 'difficulty'
    | 'advantage'
    | 'disadvantage'
    | 'bonuses'
    | 'automatic'
    | 'criticalFrom'
  >
>;
