import type { CreatureType } from '@fdw-dnd5/character';
import type { Ability, DamageType } from '@fdw-dnd5/core';
import type {
  Casting,
  CombatState,
  Context,
  Cost,
  Dispelled,
  EffectDefinition,
  SpellTarget,
} from '@fdw-dnd5/combat';
import type { Duration, EffectInput } from '@fdw-dnd5/effects';
import type { AreaDefinition, AreaInput, AreaMoment } from '@fdw-dnd5/space';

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
  /** An action by default; a minute or more takes one on each turn. */
  time?: Cost | Duration;
  /** When a spell cast with a reaction is offered; else, the game says when. */
  trigger?: Trigger;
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
    /** A `square` is flat on the ground; a `line` from afar is a wall. */
    shape:
      'cone' | 'cube' | 'cylinder' | 'emanation' | 'line' | 'sphere' | 'square';
    size: number;
    /** Added to the size for each level above that of the spell. */
    more?: number;
    /** Of a line; 5 feet by default. */
    width?: number;
    /** Of a cylinder or a wall. */
    height?: number;
  };
  /**
   * The area stays for the duration, on the map of `MapMagic`; without one, it
   * is up to the game.
   */
  lasting?: Lasting;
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
  /** The casting that it reacts to fails, if it affects the caster. */
  counters?: boolean;
  /** Ends the spells that go on on its targets, by their level. */
  dispels?: boolean;
  /** Who it affects falls prone. */
  prone?: boolean;
  /** What lasts on who is affected, under the id of the spell. */
  effect?: Pick<
    EffectInput,
    'conditions' | 'data' | 'endsOn' | 'modifiers' | 'potency'
  >;
  /** What the effect does, moment by moment. */
  definition?: Omit<EffectDefinition, 'id'>;
}

/** What lets a creature cast a spell with its reaction. */
export interface Trigger {
  /**
   * An attack roll `hit` it; it was `hurt` by someone, who the spell is cast
   * at; someone else is `casting` a spell with components, and is its target.
   */
  on: 'hit' | 'hurt' | 'casting';
  /** For `hit`: the spells that need no roll to count, by id. */
  spells?: readonly string[];
}

/** An area that stays, and what it does meanwhile. */
export interface Lasting extends Pick<
  AreaInput,
  'terrain' | 'dark' | 'light' | 'glow' | 'dispels'
> {
  /**
   * When the spell does what it does to who is inside: as it `appear`s, by
   * default, then at the moments of an area.
   */
  on?: readonly ('appear' | AreaMoment)[];
  limit?: AreaDefinition['limit'];
  /** Once it has appeared, it allows no saving throw. */
  unavoidable?: boolean;
  /** What a creature has as long as it is inside, in place of `effect`. */
  inside?: AreaInput['effect'];
  /** How far one side of a wall reaches who ends its turn there, in feet. */
  beside?: number;
  /** The caster chooses who is not affected. */
  spares?: boolean;
  /** What moving it takes, and how far it goes, in feet. */
  moves?: { cost: Cost; feet: number };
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
  /**
   * The key of an area of the map, in place of the targets, for a spell that
   * `dispels`.
   */
  aimedAt?: string;
}

/** How a spell is readied: whom it is cast at comes when it is released. */
export interface ReadyRequest extends Pick<
  CastRequest,
  'source' | 'slot' | 'free' | 'materials'
> {
  /** What the caster waits for, for the game to read. */
  trigger: string;
}

/** What a readied spell is released at. */
export type ReleaseRequest = Pick<
  CastRequest,
  'targets' | 'distance' | 'aimedAt'
>;

/** What is known of a casting before its targets. */
export type CastingPlan = Pick<
  Casting,
  | 'spell'
  | 'caster'
  | 'source'
  | 'level'
  | 'way'
  | 'resource'
  | 'ability'
  | 'difficulty'
>;

/** What a map tells the spells: see `MapMagic`. */
export interface MagicMap<C extends CombatState = CombatState> {
  /** From a creature to another; `null` for a creature off the map. */
  line(
    state: Readonly<C>,
    from: string,
    to: string,
  ): Pick<SpellTarget, 'cover' | 'distance' | 'unseen'> | null;
  /** The keys of the areas of spells that move with a creature. */
  around(state: Readonly<C>, id: string): string[];
  /** The spell that an area comes from; `null` if it is no spell, or gone. */
  spellOf(
    state: Readonly<C>,
    key: string,
  ): Pick<Dispelled, 'spell' | 'source' | 'level'> | null;
  /** Ends an area. */
  end(ctx: Context<C>, key: string): void;
}

export type { Casting };
