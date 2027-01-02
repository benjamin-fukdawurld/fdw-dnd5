import type { CreatureType, Skill } from '@fdw-dnd5/character';
import type { Ability, DamageType } from '@fdw-dnd5/core';
import type {
  Attack,
  AttackRequest,
  Casting,
  CombatState,
  Combatant,
  Context,
  Cost,
  Dispelled,
  EffectDefinition,
  Result,
  SpellTarget,
} from '@fdw-dnd5/combat';
import type { Condition, Duration, EffectInput } from '@fdw-dnd5/effects';
import type { AreaDefinition, AreaInput, AreaMoment } from '@fdw-dnd5/space';
import type { Roller } from '@fdw-tgk/dice';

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

/** When something that a spell leaves ends, by the turns. */
export interface TurnEnd {
  /** At the `start` or the `end` of the next turn, or at the end of `this` one. */
  turn: 'start' | 'end' | 'this';
  /** Whose next turn; that of the caster by default. */
  of?: 'target';
}

/** What a spell leaves on a creature, under its own id. */
export interface SpellEffect extends Pick<
  EffectInput,
  'conditions' | 'data' | 'endsOn' | 'leaves' | 'modifiers' | 'potency'
> {
  /** When it does not last as long as the spell. */
  lasts?: TurnEnd | Duration | 'dispelled';
  /**
   * Its own id, for a spell that leaves several on the same creature: see
   * `Spell.definitions`.
   */
  as?: string;
}

/** Where a spell takes its caster. */
export interface Teleport {
  /** So many feet away at most. */
  feet: number;
  /** Even where it does not see. */
  blind?: boolean;
  /** How many willing creatures within 5 feet come along. */
  along?: number;
  /** What they all take, and they stay, when the place is not free. */
  mishap?: readonly Pick<SpellDamage, 'dice' | 'type'>[];
}

/**
 * What a spell does, as data: what is filled in. An attack roll or a saving
 * throw, then the damage, the healing and the effect on each target it affects.
 */
export interface SpellDeeds {
  /** In feet. */
  range?: number | 'self' | 'touch';
  concentration?: boolean;
  /**
   * How long its effect lasts: a time, a turn, or until something `dispelled`
   * it. None for an instantaneous spell.
   */
  duration?: Duration | TurnEnd | 'dispelled';
  /** One creature by default; not for an area, nor for the caster alone. */
  targets?: {
    /** `Infinity` for as many as the caster wants. */
    count?: number;
    /** Added as the `more` of the dice. */
    more?: number;
    /** Each one is a dart or a ray: the same creature may take several. */
    repeat?: boolean;
    /** The next ones are so close to the first one, whatever the range. */
    within?: number;
    /** The caster must see them. */
    seen?: boolean;
    /** It does nothing to the others. */
    types?: readonly CreatureType[];
    /** It is cast at an object or a place, up to the game: no creature. */
    object?: boolean;
  };
  /** Whom it touches is what is inside; its size is in feet. */
  area?: {
    /**
     * A `square` is flat on the ground; a `line` from afar is a wall, and a
     * `ring` a round one, whose size is the radius.
     */
    shape:
      | 'cone'
      | 'cube'
      | 'cylinder'
      | 'emanation'
      | 'line'
      | 'ring'
      | 'sphere'
      | 'square';
    size: number;
    /** Added to the size for each level above that of the spell. */
    more?: number;
    /** An emanation that stays where it is, around where the caster was. */
    fixed?: boolean;
    /** Of a line or a ring; 5 feet by default. */
    width?: number;
    /** Of a cylinder or a wall. */
    height?: number;
    /** The caster chooses who is affected in it, up to so many. */
    chosen?: number;
    /** Not the caster. */
    others?: boolean;
    /** So many areas at most; a creature in several is affected once. */
    count?: number;
    /** Each one touches another. */
    joined?: boolean;
    /** A cube all around its point, along the squares. */
    centered?: boolean;
  };
  /**
   * The area stays for the duration, on the map of `MapMagic`; without one, it
   * is up to the game.
   */
  lasting?: Lasting;
  attack?: 'melee' | 'ranged';
  /** A missed attack still does half of the damage. */
  splash?: boolean;
  /**
   * When two of the dice of the damage are the same, the attack goes on to the
   * next target, within so many feet: once, and once more for each level.
   */
  chain?: number;
  /** An attack with a weapon, and the ability of the caster. */
  weapon?: {
    /** In place of the type of the weapon. */
    type?: DamageType;
  };
  save?: {
    ability: Ability;
    /** In place of that of the caster. */
    difficulty?: number;
    /** Whether a success still takes half of the damage. */
    half?: boolean;
    /** Made again at each of its turns, to end the effect. */
    repeat?: 'start' | 'end';
    ignoresCover?: boolean;
    /** What a target is changes its roll, or does without it. */
    mode?(
      target: Combatant,
    ): 'advantage' | 'disadvantage' | 'success' | 'failure' | null;
  };
  damage?: readonly SpellDamage[];
  /** With `ability`, that of the caster is added. */
  healing?: SpellDice & { ability?: boolean };
  temporary?: SpellDice;
  /**
   * So many hit points, divided among the targets: the `share` of each one, or
   * all that it lacks, in order.
   */
  restores?: number;
  /** The caster regains half of the damage dealt. */
  drains?: boolean;
  /** Brings a dead creature back, with so many hit points. */
  revives?: number | 'all';
  /** Who is at 0 hit points no longer dies. */
  stabilizes?: boolean;
  /** The conditions that it ends. */
  cures?: readonly Condition[];
  /** Ends the curses: the effects whose `data` says `curse`. */
  lifts?: boolean;
  /** The other effects that it ends, by name. */
  ends?: readonly string[];
  /** How many levels of exhaustion it takes away. */
  refreshes?: number;
  /** The casting that it reacts to fails, if it affects the caster. */
  counters?: boolean;
  /** Ends the spells that go on on its targets, by their level. */
  dispels?: boolean;
  /** The areas that it destroys when it is aimed at them, by name. */
  breaks?: readonly string[];
  /** Who it affects dies if it has no hit points left. */
  slays?: boolean;
  /**
   * The maximum of hit points of who it affects goes down by the damage taken,
   * until the end of a long rest.
   */
  withers?: boolean;
  /** Who it affects dies, whatever its hit points. */
  kills?: boolean;
  /** Who it affects falls prone. */
  prone?: boolean;
  /** Who is prone may use its reaction to stand up. */
  raises?: boolean;
  /**
   * Who it affects is pushed away from the caster, in feet; `ability` more for
   * each point of the modifier of the caster.
   */
  push?: number | { feet: number; ability: number };
  /** Who it affects drops what it holds. */
  disarms?: boolean;
  /** Who it affects loses its concentration. */
  distracts?: boolean;
  /** Who it affects has its speed once more, as with the Dash action. */
  hurries?: boolean;
  /** The caster appears elsewhere, where it sees, so many feet away at most. */
  teleports?: number | Teleport;
  /** What lasts on who is affected. */
  effect?: SpellEffect;
  /** Its effect raises the maximum of hit points, for each one its own roll. */
  bolsters?: SpellDice;
  /** What the caster has meanwhile, besides what it does to the others. */
  onCaster?: SpellEffect;
  /**
   * What lasts on who resists, until the start of the next turn of the caster
   * by default; its `data` says `resisted`.
   */
  resisted?: SpellEffect;
  /**
   * What it does to each target, one by one, by what it is or by a roll. It
   * replaces what the spell does; `null` for nothing.
   */
  facing?(
    target: Combatant,
    casting: CastingPlan,
    roller: Roller,
  ): SpellDeeds | null;
  /**
   * What it does, without the saving throw nor the damage, to those that the
   * caster has `favored`.
   */
  favors?: SpellDeeds;
  /** What it does next: to those it affected, or to whoever is `around`. */
  then?: Omit<SpellDeeds, 'then' | 'lasting' | 'concentration'> & {
    /** In feet around the first target, itself included, hit or not. */
    around?: number;
  };
}

/** Dice of damage, and to whom. */
export interface SpellDamage extends SpellDice {
  type: DamageType;
  /** Only to these; not for an area. */
  types?: readonly CreatureType[];
  /**
   * Each highest roll gives another die, as many as the modifier of the
   * caster; only for an attack.
   */
  bursts?: boolean;
  /** The modifier of the caster is added. */
  ability?: boolean;
}

/** A spell, as data. */
export interface Spell extends SpellDeeds {
  id: string;
  /** From 0, a cantrip, to 9. */
  level: number;
  school: School;
  /** The ids of the classes that have it on their list. */
  classes: readonly string[];
  /** An action by default; a minute or more takes one on each turn. */
  time?: Cost | Duration;
  /** When a spell cast because of something is offered; else, the game says. */
  trigger?: Trigger;
  ritual?: boolean;
  range: number | 'self' | 'touch';
  components: {
    verbal?: boolean;
    somatic?: boolean;
    /** Nothing replaces what has a `cost`, in copper pieces, or is `consumed`. */
    material?: { cost?: number; consumed?: boolean };
  };
  /** What the caster chooses among, and what each one changes. */
  options?: Readonly<Record<string, SpellDeeds>>;
  /**
   * What changes from a level: that of the slot, or that of the caster for a
   * cantrip.
   */
  from?: Readonly<Record<number, SpellDeeds>>;
  /**
   * It is cast with a weapon, or on one, that the request names: `any`, or one
   * of these that the caster holds.
   */
  weapons?: 'any' | readonly string[];
  /** Casting it again ends the one before. */
  once?: boolean;
  /** Its concentration goes on even when nobody has its effect. */
  endures?: boolean;
  /** Nothing that `dispels` ends it, or only what is cast at such a level. */
  undispellable?: boolean | number;
  /** What may be done with it on a later turn: see `Magic.again`. */
  again?: Again;
  /** How an action ends its effect: see `Magic.undo`. */
  undone?: {
    /** With a check, against the difficulty of the spell. */
    skill?: Skill;
    /** With a saving throw, in place of a check. */
    save?: Ability;
    /** Only when it was cast with this option. */
    option?: string;
    /** Who may do it. */
    by: 'bearer' | 'anyone';
    /** An action by default; `null` for nothing, when the game says so. */
    cost?: Cost | null;
    /** In place of that of the spell. */
    difficulty?: number;
  };
  /** It does nothing to these, whatever their type. */
  immune?(target: Combatant, casting: CastingPlan): boolean;
  /** What the effect does, moment by moment. */
  definition?: Omit<EffectDefinition, 'id'>;
  /** What the effects that it leaves under another id do: see `as`. */
  definitions?: Readonly<Record<string, Omit<EffectDefinition, 'id'>>>;
}

/**
 * What a spell under way does again. What is filled in replaces what the
 * casting does; `undefined` takes it out.
 */
export interface Again extends SpellDeeds {
  /** `null` for free, once a turn. */
  cost: 'action' | 'bonusAction' | null;
  /** The caster by default; else, who has the effect. */
  by?: 'bearer';
  /** On the targets of the casting. */
  same?: boolean;
  /** Its effect goes from a target at 0 hit points to another one. */
  moves?: boolean;
  /** Its effect leaves those that it is not used at. */
  switches?: boolean;
  /** The spell is over once it is used so. */
  last?: boolean;
  /** What the option of the casting changes. */
  options?: Readonly<Record<string, SpellDeeds>>;
}

/** What lets a creature cast a spell because of something else. */
export interface Trigger {
  /**
   * An attack roll `hit` it; it was `hurt` by someone, who the spell is cast
   * at; someone else is `casting` a spell with components, and is its target;
   * someone, itself included, is in a `fall`. All these are reactions.
   *
   * It has just hit someone in its own turn, `strike`: a bonus action, whose
   * damage is added to that of the attack.
   */
  on: 'hit' | 'hurt' | 'casting' | 'fall' | 'strike';
  /** For `hit`: the spells that need no roll to count, by id. */
  spells?: readonly string[];
  /** For `strike`: only with a melee weapon or an unarmed strike. */
  melee?: boolean;
}

/** An area that stays, and what it does meanwhile. */
export interface Lasting extends Pick<
  AreaInput,
  | ('terrain' | 'dark' | 'light' | 'glow' | 'sheds' | 'binds' | 'dispels')
  | ('anchors' | 'bars' | 'besideOn' | 'drifts' | 'closed' | 'quells')
  | ('steady' | 'carries' | 'sinks')
> {
  /**
   * When the spell does what it does to who is inside: as it `appear`s, by
   * default, then at the moments of an area. At the `source-end`, to everyone
   * at once.
   */
  on?: readonly ('appear' | 'source-end' | AreaMoment)[];
  limit?: AreaDefinition['limit'];
  /** Once it has appeared, it allows no saving throw. */
  unavoidable?: boolean;
  /** What a creature has as long as it is inside, in place of `effect`. */
  inside?: AreaInput['effect'];
  /** Whether the caster has it too, in the middle of an emanation. */
  self?: boolean;
  /**
   * How far one side of a wall, or what is around a square, reaches who ends
   * its turn there, in feet.
   */
  beside?: number;
  /** The caster chooses who is not affected. */
  spares?: boolean;
  /**
   * The caster chooses the types of creature it affects; or that it bars, which
   * neither charm nor frighten anyone inside.
   */
  typed?: boolean | 'barred';
  /**
   * The highest level of the spells from outside that do nothing inside, one
   * more for each level above that of the spell.
   */
  shields?: number;
  /** Once it has appeared, in place of the damage of the spell. */
  damage?: readonly SpellDamage[];
  /** It vanishes once it has dealt so much damage. */
  worth?: number;
  /** Does nothing as long as someone has its effect. */
  single?: boolean;
  /** Starts from the caster, and moves with it. */
  follows?: boolean;
  /** May start from what a creature carries, and move with it. */
  portable?: boolean;
  /**
   * What moving it takes, `null` for nothing, and how far it goes, in feet; one
   * that starts from the caster `turns` instead.
   */
  moves?: { cost: Cost | null; feet: number; turns?: boolean };
  /**
   * What it does to everyone at the start of each later turn of the caster, in
   * place of what the spell does; the last one goes on.
   */
  rounds?: readonly LastingRound[];
  /**
   * It does what it does only when it ends, with these dice more for each turn
   * of the caster that has ended meanwhile.
   */
  bursts?: string;
  /**
   * It does nothing until the game triggers it: see `MapMagic.trigger`. Then,
   * once and for all, or, when it `lasts`, at these moments too.
   */
  waits?: { lasts?: Duration; light?: AreaInput['light'] };
  /** The saving throw of who would teleport out of it. */
  escape?: Ability;
  /**
   * What each layer does to who goes through it, one after the other, as long
   * as it is there: see `MapMagic.peel`.
   */
  layers?: Readonly<Record<string, SpellDeeds>>;
  /** What it does to who comes so close, or starts its turn there. */
  near?: { feet: number; deeds: SpellDeeds };
  /** Nothing appears where there is someone. */
  vacant?: boolean;
  /** Who it affects falls upward, and comes down when it ends. */
  upward?: boolean;
}

/** What a spell does to those in its area in one of its later rounds. */
export interface LastingRound extends SpellDeeds {
  /** The caster chooses so many of them at most. */
  strikes?: number;
  /** From now on. */
  terrain?: AreaInput['terrain'];
  /** What a creature has inside, from now on. */
  inside?: AreaInput['effect'];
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
  /** One of the `options` of the spell; the first one by default. */
  option?: string;
  /** The id of the weapon of the caster, for a spell that uses one. */
  weapon?: string;
  /** Who is around the target, for a spell that bursts there, without a map. */
  near?: readonly string[];
  /** The caster has the materials of the spell, not only a focus. */
  materials?: boolean;
  /**
   * The key of an area of the map, in place of the targets, for a spell that
   * `dispels`.
   */
  aimedAt?: string;
  /** Those to whom the spell does what it `favors`. */
  favored?: readonly string[];
}

/** A spell that takes effect without being cast: see `Magic.produce`. */
export interface ProduceRequest extends Omit<
  CastRequest,
  'slot' | 'ritual' | 'free' | 'materials'
> {
  /** That of the spell by default. */
  level?: number;
}

/** How a spell is readied: whom it is cast at comes when it is released. */
export interface ReadyRequest extends Pick<
  CastRequest,
  'source' | 'slot' | 'free' | 'materials' | 'option' | 'weapon'
> {
  /** What the caster waits for, for the game to read. */
  trigger: string;
}

/** What a readied spell is released at. */
export type ReleaseRequest = Pick<
  CastRequest,
  'targets' | 'distance' | 'aimedAt' | 'near' | 'favored'
>;

/** What a spell that goes on is used again at. */
export interface AgainRequest extends ReleaseRequest {
  /** Another option than that of the casting. */
  option?: string;
}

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
  | 'option'
  | 'weapon'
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
  /** The keys of the areas of a spell of a creature. */
  areasOf(state: Readonly<C>, id: string, spell: string): string[];
  /** The spell that an area comes from; `null` if it is no spell, or gone. */
  spellOf(
    state: Readonly<C>,
    key: string,
  ): Pick<Dispelled, 'spell' | 'source' | 'level'> | null;
  /**
   * Whether an area stops the spells of a level from a creature to another; an
   * antimagic stops them all.
   */
  shields(state: Readonly<C>, from: string, to: string, level: number): boolean;
  /** Ends an area. */
  end(ctx: Context<C>, key: string): void;
  /** Who is within some feet of a creature, itself included. */
  near(state: Readonly<C>, id: string, feet: number): SpellTarget[] | null;
  /** An attack with a weapon, on the map; `null` off it. */
  attack(
    ctx: Context<C>,
    request: Omit<AttackRequest, 'distance' | 'cover' | 'unseen'>,
  ): Promise<Result<Attack>> | null;
  /** The light and the darkness of the spells may have changed. */
  dispel(ctx: Context<C>): void;
}

export type { Casting };
