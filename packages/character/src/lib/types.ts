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
