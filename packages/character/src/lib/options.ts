import type { Ability, DamageType } from '@fdw-dnd5/core';
import type { Size } from './size.js';
import type { Skill } from './skills.js';
import type { HitDie, Senses } from './types.js';

/** What a creature knows how to use. The gear of `equipment` has the same. */
export interface Training {
  armor: ('light' | 'medium' | 'heavy' | 'shield')[];
  /** Categories, or ids of weapons. */
  weapons: string[];
}

export type FeatCategory =
  'origin' | 'general' | 'fighting-style' | 'epic-boon';

/** Something left to the player. */
export type Choice = {
  /** Its name, among the choices of what offers it. */
  id: string;
  /** How many to pick; 1 by default. */
  count?: number;
} & (
  | { kind: 'skill'; from?: readonly Skill[] }
  | { kind: 'tool'; from?: readonly string[] }
  /** Skills and tools, in any combination. */
  | { kind: 'proficiency' }
  | { kind: 'language'; from?: readonly string[] }
  /**
   * An ability to raise by 1 for each pick. The same one may be picked `each`
   * times, up to a score of `max`.
   */
  | { kind: 'ability'; from?: readonly Ability[]; each?: number; max?: number }
  /** Any category by default. */
  | { kind: 'feat'; categories?: readonly FeatCategory[] }
  /**
   * A spell of the `list` of a class, at one level, for the `Spellcasting` of
   * this id. Those above cantrips are always prepared.
   */
  | {
      kind: 'spell';
      to: string;
      list: string;
      level: number;
      uses?: SpellUses;
    }
  /** One of these, each with what it gives. */
  | { kind: 'option'; options: Readonly<Record<string, Grants>> }
);

export type ChoiceKind = Choice['kind'];

/** How many times a spell is cast without a slot between two long rests. */
export type SpellUses = number | 'proficiency-bonus';

/** What gives spells. Those of one id add up; one of them says the ability. */
export interface SpellGrants {
  /** That of the `Spellcasting`. */
  id: string;
  ability?: Ability;
  cantrips?: readonly string[];
  /** Always prepared, with their uses without a slot; 0 for none. */
  prepared?: Readonly<Record<string, SpellUses>>;
}

/** What a species, a background, a class, a level or a feat gives. */
export interface Grants {
  size?: Size;
  /** In feet. The highest one counts, as for the range of each sense. */
  speed?: number;
  senses?: Senses;
  saves?: readonly Ability[];
  skills?: readonly Skill[];
  tools?: readonly string[];
  languages?: readonly string[];
  armor?: Readonly<Training['armor']>;
  weapons?: readonly string[];
  resistances?: readonly DamageType[];
  hitPointsPerLevel?: number;
  /** How many sizes larger it counts as to carry things. */
  carrySizes?: number;
  /** What it starts with: how many of each item. */
  items?: Readonly<Record<string, number>>;
  /** The paths of choices of tools: one of each tool picked there. */
  itemsPicked?: readonly string[];
  /** What it starts with, in copper pieces. */
  money?: number;
  /** The names of what the rules or the game must know of. */
  features?: readonly string[];
  /** Feats that are not chosen; `picks` answers their choices of options. */
  feats?: readonly {
    id: string;
    picks?: Readonly<Record<string, string>>;
  }[];
  spells?: SpellGrants;
  choices?: readonly Choice[];
  /**
   * What an option or a feat gives later on, by level of the character. For a
   * `Progression`, its own levels.
   */
  levels?: Readonly<Record<number, Grants>>;
}

/** Something that gives more as a level goes up. */
export interface Progression extends Grants {
  id: string;
  /** By level of the character, or of the class for a class. */
  levels?: Readonly<Record<number, Grants>>;
}

export type Species = Progression;

export interface Background extends Grants {
  id: string;
}

/** A class: what it gives itself goes to who starts with it. */
export interface CharacterClass extends Progression {
  hitDie: HitDie;
  /**
   * The abilities that a character with several classes needs at 13: one of
   * each group.
   */
  primary: readonly (readonly Ability[])[];
  /** What it gives instead to who takes it after another class. */
  multiclass: Grants;
}

export interface Feat extends Grants {
  id: string;
  category: FeatCategory;
  requires?: {
    /** Of the character. */
    level?: number;
    /** One of these abilities at 13. */
    abilities?: readonly Ability[];
    feature?: string;
  };
  /**
   * Whether it can be taken again; with `distinct`, only with another answer
   * to this choice of options.
   */
  repeatable?: true | { distinct: string };
}

/** What a character is made of. A game may add its own to that of the SRD. */
export interface Catalog {
  /** What everyone has, whatever its origin. */
  common?: Grants;
  species: Readonly<Record<string, Species>>;
  backgrounds: Readonly<Record<string, Background>>;
  classes: Readonly<Record<string, CharacterClass>>;
  feats: Readonly<Record<string, Feat>>;
  /** What a choice without a list of its own offers. */
  tools: readonly string[];
  languages: readonly string[];
  /** What a choice of spells picks from. */
  spells: Readonly<
    Record<string, { level: number; classes: readonly string[] }>
  >;
}
