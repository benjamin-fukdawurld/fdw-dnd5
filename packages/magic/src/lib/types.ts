import type { CreatureType } from '@fdw-dnd5/character';
import type { Ability, DamageType } from '@fdw-dnd5/core';
import type {
  Casting,
  Cost,
  EffectDefinition,
  SpellTarget,
} from '@fdw-dnd5/combat';
import type { Duration, EffectInput } from '@fdw-dnd5/effects';

export type School =
  | 'abjuration'
  | 'conjuration'
  | 'divination'
  | 'enchantment'
  | 'evocation'
  | 'illusion'
  | 'necromancy'
  | 'transmutation';

/** Dice that grow with the spell. */
export interface SpellDice {
  /** In the notation of the dice: `8d6`. */
  dice: string;
  /**
   * Added for each level above that of the spell, or each time a cantrip grows,
   * at levels 5, 11 and 17: `1d6`, or `5`.
   */
  more?: string;
}

/**
 * A spell, as data. What it does is what is filled in: an attack roll or a
 * saving throw, then the damage, the healing and the effect on each target it
 * affects.
 */
export interface Spell {
  id: string;
  /** From 0, a cantrip, to 9. */
  level: number;
  school: School;
  /** The ids of the classes that have it on their list. */
  classes: readonly string[];
  /** An action by default; a minute or more is not for a fight. */
  time?: Cost | Duration;
  ritual?: boolean;
  /** In feet. */
  range: number | 'self' | 'touch';
  components: {
    verbal?: boolean;
    somatic?: boolean;
    /** Nothing replaces what has a `cost`, in copper pieces, or is `consumed`. */
    material?: { cost?: number; consumed?: boolean };
  };
  concentration?: boolean;
  /**
   * How long its effect lasts: a time, or until the start or the end of the
   * next turn of the caster. None for an instantaneous spell.
   */
  duration?: Duration | { turn: 'start' | 'end' };
  /** One creature by default; not for an area, nor for the caster alone. */
  targets?: {
    count?: number;
    /** Added as the `more` of the dice. */
    more?: number;
    /** Each one is a dart or a ray: the same creature may take several. */
    repeat?: boolean;
    /** The caster must see them. */
    seen?: boolean;
    /** It does nothing to the others. */
    types?: readonly CreatureType[];
  };
  /** Whom it touches is what is inside; its size is in feet. */
  area?: {
    shape: 'cone' | 'cube' | 'cylinder' | 'emanation' | 'line' | 'sphere';
    size: number;
  };
  attack?: 'melee' | 'ranged';
  save?: {
    ability: Ability;
    /** Whether a success still takes half of the damage. */
    half?: boolean;
    /** Made again at each of its turns, to end the effect. */
    repeat?: 'start' | 'end';
    ignoresCover?: boolean;
  };
  damage?: readonly (SpellDice & { type: DamageType })[];
  /** With `ability`, that of the caster is added. */
  healing?: SpellDice & { ability?: boolean };
  temporary?: SpellDice;
  /** What lasts on who is affected, under the id of the spell. */
  effect?: Pick<
    EffectInput,
    'conditions' | 'data' | 'endsOn' | 'modifiers' | 'potency'
  >;
  /** What the effect does, moment by moment. */
  definition?: Omit<EffectDefinition, 'id'>;
}

/** By id. */
export type Spells = Readonly<Record<string, Spell>>;

/** How a spell is cast; everything has a default. */
export interface CastRequest {
  /**
   * Whom it is cast at, or who is in its area. Fewer than the darts or the rays
   * of the spell share them in turn. The caster itself for a spell on oneself.
   */
  targets?: readonly (string | SpellTarget)[];
  /** From the caster to the point of origin of an area, in feet. */
  distance?: number;
  /** The `Spellcasting` to use; the first one that has the spell. */
  source?: string;
  /** The resource of a slot; the lowest one that is enough. */
  slot?: string;
  /** Without a slot, 10 minutes longer. */
  ritual?: boolean;
  /** Without a slot, with a use of what gives the spell. */
  free?: boolean;
  /** The caster has the materials of the spell, not only a focus. */
  materials?: boolean;
}

export type { Casting };
