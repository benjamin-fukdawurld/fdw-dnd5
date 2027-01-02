import type { CreatureType, Senses, Size } from '@fdw-dnd5/character';
import type { Ability, DamageType } from '@fdw-dnd5/core';
import type { Condition } from './conditions.js';

/** A point in a fight: the start or the end of a turn. */
export interface TurnPoint {
  /** Whose turn. */
  id: string;
  round: number;
  phase: 'start' | 'end';
}

/** Outside of a fight, where no turn is counted. */
export interface TimeLeft {
  seconds: number;
}

/** When something ends. */
export type Until = TurnPoint | TimeLeft;

/** A duration as the rules write it. */
export interface Duration {
  amount: number;
  unit: 'round' | 'minute' | 'hour' | 'day';
}

/**
 * What may end an effect early. The rules of a fight tell the bearer those
 * before the rests; a game may add its own.
 */
export type EndingEvent =
  | 'attacks'
  | 'deals-damage'
  | 'takes-damage'
  /** An attack roll was made against it. */
  | 'targeted'
  /** Used an action, a bonus action or a reaction, but to attack. */
  | 'acts'
  /** Cast a spell. */
  | 'casts'
  /** Spoke aloud, as for a spell with a verbal component. */
  | 'speaks'
  /** Did something to another creature: an attack, damage, a spell. */
  | 'affects'
  /** Has just cast a spell, which is still in `pending.casting`. */
  | 'cast'
  /** Can take no action any more, dead or not. */
  | 'incapacitated'
  | 'short-rest'
  | 'long-rest'
  | 'dawn'
  | (string & {});

/** A saving throw made again each turn, which ends the effect. */
export interface RepeatedSave {
  ability: Ability;
  difficulty: number;
  /** At the start or the end of the turns of the bearer. */
  phase: 'start' | 'end';
}

/** What an effect may keep its bearer from doing. */
export type Denied =
  /** Also the attacks, for the first one. */
  | 'action'
  | 'bonusAction'
  | 'reaction'
  /** Only the opportunity attacks. */
  | 'opportunity'
  | 'attack'
  /** Only the attacks from afar with a weapon. */
  | 'shoot'
  | 'cast'
  /** The Magic action, and what a spell under way does again. */
  | 'magic';

type SpeedChanges = Partial<
  Record<'burrow' | 'climb' | 'fly' | 'swim', number | 'walk'>
>;

/** What an effect changes on its bearer as long as it lasts. */
export interface Modifiers {
  armorClass?: number;
  /** Added to the armor class too, but only in armor. */
  armored?: number;
  /** In feet. */
  speed?: number;
  /** The lowest armor class it has, everything counted. */
  armorMinimum?: number;
  /** Its armor class without armor, before its dexterity. */
  armorBase?: number;
  /** The latest one counts. */
  size?: Size;
  /** By how many sizes it is larger, or smaller below 0. */
  grows?: number;
  /** The highest one counts, that of the creature included. */
  senses?: Senses;
  /** Special speeds, as `senses`; `walk` for that of its feet. */
  speeds?: SpeedChanges;
  /** The only ways it has to move, in place of its own. */
  onlySpeeds?: SpeedChanges;
  /** Stays in the air whatever happens. */
  hovers?: boolean;
  /** Goes twice as fast, once what adds to its speed is counted. */
  doublesSpeed?: boolean;
  /** Goes through the space of any larger creature. */
  nimble?: boolean;
  /** A larger creature is enough to hide behind. */
  hidesBehind?: boolean;
  /** Drags for free who it grapples, if no larger than itself. */
  dragsFreely?: boolean;
  /** The damage it deals ignores the resistance to these types. */
  pierces?: DamageType[];
  /** Goes half as fast, once the rest is counted. */
  halvesSpeed?: boolean;
  /** Its speed is 0, whatever else is there. */
  stops?: boolean;
  /**
   * No difficult terrain slows it down, and magic neither slows it down nor
   * paralyzes or restrains it.
   */
  unhindered?: boolean;
  /** The levels of exhaustion that nothing removes as long as it lasts. */
  exhaustion?: number;
  /** The lost hit points that nothing gives back as long as it lasts. */
  wounds?: number;
  /** Does not need to sleep: its long rests are shorter, and it stays awake. */
  sleepless?: boolean;
  /**
   * As long as it is exhausted, its hit dice give half, and its long rests
   * give back neither hit points nor a level of exhaustion.
   */
  restless?: boolean;
  /** Cannot speak, nor cast a spell with a verbal component. */
  mute?: boolean;
  /** Added to the maximum of hit points, and to those it has. */
  maximum?: number;
  /** Nothing gives it hit points back. */
  unhealing?: boolean;
  resists?: DamageType[];
  /** Resistant to any damage. */
  resistsAll?: boolean;
  vulnerable?: DamageType[];
  /** The damage that does nothing to it. */
  immune?: DamageType[];
  /** The conditions it cannot get; those it has do nothing meanwhile. */
  wards?: Condition[];
  /** The same, only for what comes from some creatures. */
  wardsFrom?: { types: CreatureType[]; conditions: Condition[] };
  /** The conditions that do nothing meanwhile, though it may get them. */
  voids?: Condition[];
  denies?: Denied[];
  /** An action or a bonus action in a turn, not both. */
  oneAction?: boolean;
  /** A single attack with the Attack action. */
  oneAttack?: boolean;
  /** Does not stand up. */
  pinned?: boolean;
  /** The chances out of 100 that a spell with gestures fails. */
  fumbles?: number;
  /** Once a turn, jumps this far for this much movement, in feet. */
  leaps?: { feet: number; cost: number };
  /** The next fall does not hurt it, and ends the effect. */
  floats?: boolean;
  /** Sees the invisible. */
  seesInvisible?: boolean;
  /** The light it gives around, in feet; the dim one goes farther. */
  sheds?: { bright: number; dim: number };
  /**
   * On another plane: nothing goes from there to the others, nor back. `alone`
   * out of reach of everyone, even of those who are away too.
   */
  away?: boolean | 'alone';
  /**
   * The highest slot that casting a spell may spare, when a d4 gives its
   * level.
   */
  recallsSlots?: number;
  /** The names of the effects that do nothing as long as it lasts. */
  suppresses?: string[];
  /** No other magical effect does anything as long as it lasts. */
  quells?: boolean;
  /** What would kill it without any damage ends this effect instead. */
  outlives?: boolean;
}

/** Those that add up. */
export type NumericModifier =
  | 'armorClass'
  | 'armored'
  | 'exhaustion'
  | 'grows'
  | 'maximum'
  | 'speed'
  | 'wounds';

type Scalar = string | number | boolean | null;

/** Something that lasts on a creature, its bearer. Plain data. */
export interface ActiveEffect {
  /** Its name in the rules. Two effects of one name do not add up. */
  id: string;
  /** What it comes from: the id of a creature, or a name; `null` if unknown. */
  source: string | null;
  /** `null` when it lasts until it is removed. */
  until: Until | null;
  endsOn: EndingEvent[];
  save: RepeatedSave | null;
  /** Of two effects of one name, the higher one applies. */
  potency: number;
  /** What the bearer has as long as it lasts. */
  conditions: Condition[];
  modifiers: Modifiers;
  /** The id of who concentrates on it: it ends with that concentration. */
  heldBy?: string;
  /** Of the spell that put it, 0 for a cantrip; none for what is no spell. */
  level?: number;
  /**
   * What comes over its bearer when it ends, until the end of its next turn.
   */
  leaves?: { id: string; conditions?: Condition[]; modifiers?: Modifiers };
  /**
   * For its definition to read: the die of a feature, a chosen type… `used`
   * goes back to `false` at the start of any turn.
   */
  data: Record<string, Scalar | Scalar[]>;
}

/** What an effect starts from; the rest has a default. */
export type EffectInput = Pick<ActiveEffect, 'id'> &
  Partial<Omit<ActiveEffect, 'id'>>;

/** Whatever has effects: a combatant, or what a test knows of it. */
export interface Bearer {
  readonly effects: readonly ActiveEffect[];
}

/** A condition a creature has, and what gives it. */
export interface ActiveCondition {
  condition: Condition;
  source: string | null;
  until: Until | null;
}

/** When a resource comes back, and how much of it. */
export interface Recovery {
  on:
    | 'turn-start'
    /** The start of any turn, for what is used once per turn. */
    | 'each-turn'
    | 'initiative'
    | 'short-rest'
    | 'long-rest'
    | 'dawn'
    | (string & {});
  /** All of it, a number, or dice such as `1d6+4`. */
  amount: number | 'all' | (string & {});
  /** Only on this or more on a d6: a recharge of 5–6 is `5`. */
  recharge?: number;
}

/** Something counted: the uses of a feature, charges, slots. */
export interface Resource {
  current: number;
  max: number;
  recovers: Recovery[];
}

/** By name. */
export type Resources = Record<string, Resource>;
