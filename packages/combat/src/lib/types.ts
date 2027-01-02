import type {
  Creature,
  CreatureType,
  Senses,
  SheetTest,
  Situation,
  Skill,
} from '@fdw-dnd5/character';
import type { Ability, Bonus } from '@fdw-dnd5/core';
import type { ActiveEffect, Condition, Resources } from '@fdw-dnd5/effects';
import type { DamageType, Gear, Mastery, Weapon } from '@fdw-dnd5/equipment';
import type { Dice } from '@fdw-tgk/dice';
import type { TurnEvents, TurnState } from '@fdw-tgk/turn';
import type { Cover } from './cover.js';

export interface HitPoints {
  current: number;
  max: number;
  /** Lost first. */
  temporary: number;
}

export interface DeathSaves {
  successes: number;
  failures: number;
  /** At 0 hit points, but no longer dying. */
  stable: boolean;
}

export interface Defenses {
  resistances: DamageType[];
  vulnerabilities: DamageType[];
  immunities: DamageType[];
  conditions: Condition[];
}

/** What a creature may still do; back to full at the start of its turn. */
export interface Budget {
  action: boolean;
  bonusAction: boolean;
  reaction: boolean;
  /** The attacks left from the Attack action already taken. */
  attacks: number;
  /** The feet of movement used. */
  moved: number;
  /** Each one adds the speed to the movement. */
  dashes: number;
  /** The object it may handle for free. */
  interaction: boolean;
  /** The `loading` weapons fired with the last Attack action. */
  fired: string[];
  /** The light weapons used with the Attack action, for one extra attack. */
  light: { weapon: string; thrown: boolean }[];
  /** Whether that extra attack was made. */
  lightUsed: boolean;
  /** The hit that allows a Cleave in the turn being played, by anyone. */
  cleave: { weapon: string; target: string; used: boolean } | null;
  /** The action just taken, for a feature that may follow it once. */
  followUp: 'attack' | 'magic' | null;
  /** Whether it made the jump that an effect allows once a turn. */
  leapt: boolean;
}

export type Cost = 'action' | 'bonusAction' | 'reaction';

/** A way to move. */
export type Movement = 'walk' | 'burrow' | 'climb' | 'fly' | 'swim';

/** The special speeds of a creature, in feet; none by default. */
export type Speeds = Partial<Record<Exclude<Movement, 'walk'>, number>> & {
  /** Stays in the air whatever happens to it, unless it dies. */
  hover?: boolean;
};

/** Who a creature rides. */
export interface Riding {
  mount: string;
  /** Moves as its rider directs it, on the turn of the rider. */
  controlled: boolean;
}

/** A creature in a fight. Plain data. */
export interface Combatant {
  creature: Creature;
  gear: Gear;
  hitPoints: HitPoints;
  /** `null` for a creature that dies at 0 hit points, as most monsters do. */
  deathSaves: DeathSaves | null;
  dead: boolean;
  defenses: Defenses;
  /** What lasts on it, the conditions included. */
  effects: ActiveEffect[];
  /** What it can use up: features, charges, Heroic Inspiration… */
  resources: Resources;
  /** From 0 to 6, which is death. */
  exhaustion: number;
  /** In feet, before what the conditions take away. */
  speed: number;
  /** Changed by the same amounts as `speed`. */
  speeds: Speeds;
  /** The game says when a creature goes under, and comes out. */
  underwater: boolean;
  /** In dim light or darkness, when no map says it. */
  shaded: boolean;
  /** Moves more than it can carry: 5 feet at most. The game says so. */
  overloaded: boolean;
  /** `null` on its own feet. */
  riding: Riding | null;
  /** How many attacks one Attack action gives. */
  attacksPerAction: number;
  /** The ids of the weapons in hand. */
  wielded: string[];
  /**
   * What is left to shoot, by id of the ammunition of the weapon, or of the
   * weapon itself when it names none.
   */
  ammunition: Record<string, number>;
  /** Took the Dodge action, until the start of its next turn. */
  dodging: boolean;
  budget: Budget;
}

/** What a combatant starts from; the rest has a default. */
export type CombatantInput = Pick<Combatant, 'creature'> &
  Partial<
    Pick<
      Combatant,
      | 'gear'
      | 'effects'
      | 'resources'
      | 'exhaustion'
      | 'speed'
      | 'speeds'
      | 'underwater'
      | 'shaded'
      | 'overloaded'
      | 'riding'
      | 'attacksPerAction'
      | 'wielded'
      | 'ammunition'
    >
  > & {
    /** The maximum; the current hit points start there. */
    hitPoints: number;
    /** Makes death saving throws at 0 hit points instead of dying. */
    deathSaves?: boolean;
    defenses?: Partial<Defenses>;
  };

/** What a test knows of the state of a combatant. */
export interface Status {
  id: string;
  type: CreatureType;
  effects: ActiveEffect[];
  resources: Resources;
  senses: Senses;
  /** Whether it can use a reaction now. */
  reaction: boolean;
  exhaustion: number;
  /** Whether the Dodge action still counts. */
  dodging: boolean;
}

/** Something used up while a roll was being resolved. */
export type Spending = { creature: string } & (
  | { cost: Cost }
  | { resource: string; amount: number }
  /** One of its effects, which does something once a turn: see `data.used`. */
  | { effect: string }
);

/**
 * What the pipeline of a roll works on. It cannot reach the combatants: what
 * is used up there is written down, and paid once the roll is done.
 */
export interface Spendable {
  spent: Spending[];
}

/** A d20 test made in a fight, with what the effects need to read. */
export interface CombatTest extends SheetTest, Spendable {
  roller: Status;
  /** For an attack. */
  target: (Status & { distance: number; unseen?: Side[] }) | null;
  weapon: Weapon | null;
  purpose: 'initiative' | 'death-save' | 'concentration' | null;
  /** The spell that asks for it. */
  spell?: SpellMark;
  /** For the attack of a spell: with the hand, and not from afar. */
  melee?: boolean;
  /** The conditions that a success avoids or ends. */
  against: Condition[];
  /** Those who may change how it ends: see `onWitnessed`. */
  witnesses: Witness[];
}

/** Someone who may act on the test of anyone, itself included. */
export interface Witness extends Status {
  /** From who rolls, in feet; `null` when only the game knows. */
  distance: number | null;
}

export interface DamagePart {
  dice: Dice;
  type: DamageType;
  bonuses: Bonus[];
  /** Thrown by the pipeline, unless given: one roll may hurt several targets. */
  rolls: number[];
  /** How many times the dice are thrown, for the best total; 1 by default. */
  attempts?: number;
  /** The effect that added it. */
  source?: string;
  /** Not halved by what halves the rest, as a save: it comes from elsewhere. */
  whole?: boolean;
}

/** The spell that a roll comes from. */
export interface SpellMark {
  id: string;
  /** The one it is cast at; 0 for a cantrip. */
  level: number;
}

/** The hit that damage comes from. */
export interface Strike {
  weapon: Weapon;
  thrown: boolean;
  /** Whether both hands hold the weapon. */
  twoHands: boolean;
  /** What the ability of the attack may add. */
  ability: Bonus;
  /** The d20 that counts. */
  natural: number | null;
  extra: 'light' | 'cleave' | null;
}

export interface DamageResult {
  /** By type: what was rolled, then what is left after the defenses. */
  types: { type: DamageType; rolled: number; taken: number }[];
  total: number;
}

/** Damage, from its dice to what a target takes. Plain data. */
export interface Damage extends Spendable {
  target: string;
  /** `null` when nobody attacks, as for a trap. */
  attacker: string | null;
  /** Their state, for the effects to read. */
  bearers: { target: Status; attacker: Status | null };
  /** Twice the dice. */
  critical: boolean;
  /** `null` when it is not that of an attack with a weapon. */
  strike: Strike | null;
  /** The spell it comes from; `hit` when its attack roll did. */
  spell?: SpellMark & {
    hit: boolean;
    /** How many dice the highest ones may add, one for each. */
    bursts?: number;
  };
  /** Nothing the attacker has may raise it, as for a Graze. */
  fixed: boolean;
  parts: DamagePart[];
  /** What a lower die counts for; 0 by default. */
  minimum: number;
  /** What halves the damage, as a successful save. Each one does. */
  halved: string[];
  /** Then taken off the whole, type by type, before the resistances. */
  reductions: Bonus[];
  defenses: Omit<Defenses, 'conditions'>;
  /** Resistant to every type, as when petrified. */
  resistsAll: boolean;
  /** The types whose resistance does not count. */
  pierced: DamageType[];
  /** Those of the target, before the damage. */
  hitPoints: HitPoints;
  /** The target is in dim light or darkness. */
  shaded: boolean;
  /**
   * Leaves the target at 1 hit point, unless it dies at once; `always` even
   * then.
   */
  survives: boolean | 'always';
  /** Taken whole: nothing lowers it nor prevents it. */
  certain?: boolean;
  /** `null` until it is resolved. */
  result: DamageResult | null;
}

export interface DamageRequest {
  target: string;
  attacker?: string | null;
  critical?: boolean;
  fixed?: boolean;
  strike?: Strike | null;
  spell?: Damage['spell'];
  /** Leaves the target unconscious at 1 hit point rather than at 0. */
  knockOut?: boolean;
  /** Nothing lowers it nor prevents it. */
  certain?: boolean;
  halved?: string[];
  parts: {
    dice: Dice | string;
    type: DamageType;
    bonuses?: Bonus[];
    rolls?: number[];
  }[];
}

/** A roll of damage on several creatures, each with its saving throw. */
export interface BlastRequest {
  attacker?: string | null;
  /** With what the situation brings to each save, as a cover. */
  targets: { id: string; situation?: Omit<Situation, 'difficulty'> }[];
  save: Pick<SaveRequest, 'ability' | 'difficulty' | 'against' | 'spell'>;
  /** Whether a success still takes half of it; it does by default. */
  half?: boolean;
  parts: Omit<DamageRequest['parts'][number], 'rolls'>[];
}

/** A saving throw that a creature makes in a fight. */
export interface SaveRequest {
  ability: Ability;
  difficulty: number;
  /** The conditions that a success avoids or ends. */
  against?: readonly Condition[];
  situation?: Omit<Situation, 'difficulty'>;
  spell?: SpellMark;
}

/** What a blast did to one creature. */
export interface Blasted {
  id: string;
  save: CombatTest;
  /** `null` when the save avoids it all. */
  damage: Damage | null;
}

/** Healing, from its dice to its total. Plain data. */
export interface Healing extends Spendable {
  target: string;
  /** The state of the target, for the effects to read. */
  bearer: Status;
  dice: Dice | null;
  bonuses: Bonus[];
  rolls: number[];
  /** `null` until it is resolved. */
  total: number | null;
}

export interface HealingRequest {
  target: string;
  /** None for a fixed amount, given as a bonus. */
  dice?: Dice | string;
  bonuses?: Bonus[];
}

/** The two creatures of an attack. */
export type Side = 'attacker' | 'target';

export interface AttackRequest {
  /** The ids of the combatants. */
  attacker: string;
  target: string;
  /** The id of one of the weapons of the attacker. */
  weapon: string;
  /** In feet; the game knows the positions. */
  distance: number;
  /** An action by default; `null` for a free attack. */
  cost?: Cost | null;
  /**
   * An attack that another one allows, in place of `cost`. `light`: with a
   * second light weapon, as a bonus action, or for free with the Nick mastery.
   * `cleave`: on a second creature, next to the one just hit.
   */
  extra?: 'light' | 'cleave';
  /** With both hands, for a versatile weapon. */
  twoHands?: boolean;
  /** `false` to do without the mastery of the weapon. */
  mastery?: boolean;
  /** Knocks out instead of killing; only for a melee attack. */
  knockOut?: boolean;
  /** Replaces the usual ability of the weapon. */
  ability?: Ability;
  /** Of the target, the best one if there are several. */
  cover?: Cover;
  /**
   * Who the other cannot see for want of light or of a clear view. The
   * conditions, as `invisible`, count by themselves.
   */
  unseen?: Side[];
  /** Its difficulty replaces the armor class. */
  situation?: Situation;
  /** In place of that of the weapon. */
  damageType?: DamageType;
  /** Damage dealt with that of the weapon. */
  added?: { dice: Dice | string; type: DamageType }[];
}

/** An attack in progress. Plain data. */
export interface Attack {
  request: AttackRequest;
  /** Beyond the reach: the weapon leaves the hand. */
  thrown: boolean;
  /** What the weapon also does, for this attacker. */
  mastery: Mastery | null;
  test: CombatTest | null;
  /** `null` until it hits, or grazes. */
  damage: Damage | null;
}

/** Someone whose reach a creature leaves, and what they would strike with. */
export type Threat = Omit<
  AttackRequest,
  'target' | 'cost' | 'extra' | 'weapon' | 'distance'
> & {
  /** An unarmed strike by default. */
  weapon?: string;
  /** Before it leaves; 5 feet by default. */
  distance?: number;
};

/** A grapple or a shove: an unarmed strike that a saving throw avoids. */
export interface ManeuverRequest {
  attacker: string;
  target: string;
  /** In feet. */
  distance: number;
  /** One of the attacks of the action by default; `null` for a free one. */
  cost?: Cost | null;
  /** The target chooses; its better one by default. */
  save?: 'strength' | 'dexterity';
  /** Of the saving throw. */
  situation?: Omit<Situation, 'difficulty'>;
}

/** An action that is a check with a skill. */
export interface SkillRequest<S extends Skill = Skill> {
  skill: S;
  /** An action by default. */
  cost?: Cost;
  /** Replaces the usual ability of the skill. */
  ability?: Ability;
  situation?: Situation;
}

/** The skills of the Search, Study and Influence actions. */
export type SearchSkill = 'insight' | 'medicine' | 'perception' | 'survival';
export type StudySkill =
  'arcana' | 'history' | 'investigation' | 'nature' | 'religion';
export type InfluenceSkill =
  | 'animal-handling'
  | 'deception'
  | 'intimidation'
  | 'performance'
  | 'persuasion';

/** Whom a spell is cast at. */
export interface SpellTarget {
  id: string;
  /** In feet; that of the map by default, or 5 feet without one. */
  distance?: number;
  /** For an area, from its point of origin. */
  cover?: Cover;
  /** Who does not see the other, as for an attack. */
  unseen?: Side[];
  /** Of the attack roll or of the saving throw. */
  situation?: Omit<Situation, 'difficulty'>;
  /** Does not resist: its saving throw fails without a roll. */
  willing?: boolean;
  /** Of the hit points that a spell divides, how many it gets. */
  share?: number;
}

/** What a spell did to one target. */
export interface SpellOutcome {
  /** Of the creature, or the key of the area it was aimed at. */
  id: string;
  /** Whether it did what it does: it hit, the save failed… */
  affected: boolean;
  /** For a spell that `dispels`: those that were going on, one by one. */
  dispelled?: Dispelled[];
  /** The attack roll or the saving throw. */
  test: CombatTest | null;
  damage: Damage | null;
  healing: Healing | null;
}

/** A spell that went on, and that another one tried to end. */
export interface Dispelled {
  spell: string;
  /** Who had cast it. */
  source: string | null;
  level: number;
  /** `null` when it needs no check. */
  test: CombatTest | null;
  ended: boolean;
}

/** A spell being cast. Plain data; the rules are in `@fdw-dnd5/magic`. */
export interface Casting {
  spell: string;
  caster: string;
  /** The `Spellcasting` it is cast with. */
  source: string;
  /** The one it is cast at; 0 for a cantrip. */
  level: number;
  way: 'cantrip' | 'slot' | 'ritual' | 'free';
  /** The resource that it uses. */
  resource: string | null;
  ability: Ability;
  /** Of the saving throws against it. */
  difficulty: number;
  /** What the caster chose, among what the spell offers. */
  option?: string;
  /** The id of the weapon it is cast with, or on. */
  weapon?: string;
  /** What it is ready for: it is only held for now. */
  readied?: string;
  /** How many more Magic actions it takes, one a turn, before it acts. */
  left?: number;
  /** The id of who made it fail with a Counterspell or the like. */
  counteredBy?: string;
  /** It failed by itself: the gestures of who is slowed. */
  fumbled?: boolean;
  /** Who is around the target, for a spell that bursts there. */
  near?: string[];
  /** Those that the caster favors, for a spell that treats them otherwise. */
  favored?: string[];
  /** The key of the area of a map that it aims at, in place of creatures. */
  aimedAt?: string;
  /** One by one: the same creature may be there twice. */
  targets: SpellTarget[];
  /** Empty until it is resolved. */
  outcomes: SpellOutcome[];
}

/** What the Help action gives, until the next turn of the helper. */
export type Aid =
  /** Advantage to the next attack of one of the allies on an enemy. */
  | { target: string; allies: string[] }
  /** Advantage to the next check of an ally with a skill the helper knows. */
  | { ally: string; skill: Skill };

export type CombatEvents = TurnEvents & {
  'combat.damaged': { id: string; amount: number };
  /** With the hit points really gained. */
  'combat.healed': { id: string; amount: number };
  /** Fell to 0 hit points without dying. */
  'combat.downed': { id: string };
  'combat.died': { id: string };
  /** Came back from the dead, and in the turns. */
  'combat.revived': { id: string };
  /** No longer on its mount, without having wanted it. */
  'combat.unseated': { id: string; mount: string };
  /** Left unconscious at 1 hit point. */
  'combat.knocked-out': { id: string };
  /**
   * Pushed straight away from `by`, a creature or a point of the map, up to
   * `feet`, or pulled towards it. The game moves it, unless there is a map.
   */
  'combat.pushed': {
    id: string;
    by: string | { x: number; y: number };
    feet: number;
    pull?: boolean;
  };
};

/** Who is about to be the target of whom. */
export interface Aim {
  by: string;
  target: string;
  lost: boolean;
}

export interface Fall {
  id: string;
  /** From how high. */
  feet: number;
}

/** The state of a fight. Plain data; a game may add its own fields. */
export interface CombatState extends TurnState<CombatEvents> {
  combatants: Record<string, Combatant>;
  /** What is being resolved, for the effects to read; all `null` in between. */
  pending: {
    attack: Attack | null;
    test: CombatTest | null;
    damage: Damage | null;
    healing: Healing | null;
    casting: Casting | null;
    /** An attack or a harmful spell aimed at someone; `lost` if it is warded. */
    aim: Aim | null;
    /** A fall high enough to hurt. */
    fall: Fall | null;
  };
}

/** Why an action is not possible. */
export type CombatRefusal =
  | { code: 'combat.not-its-turn'; detail: { id: string } }
  | { code: 'combat.incapacitated'; detail: { id: string } }
  | { code: 'combat.dead'; detail: { id: string } }
  | { code: 'combat.spent'; detail: { cost: Cost | 'interaction' } }
  | { code: 'combat.no-movement'; detail: { needed: number; left: number } }
  /** It has not the speed to fly or burrow. */
  | { code: 'combat.no-speed'; detail: { movement: Movement } }
  /** Prone, a creature only crawls or stands up. */
  | { code: 'combat.prone'; detail: { id: string } }
  | { code: 'combat.too-far'; detail: { feet: number; max: number } }
  /** More than one size larger. */
  | { code: 'combat.too-large'; detail: { id: string } }
  /** Not on the same plane. */
  | { code: 'combat.away'; detail: { id: string } }
  /** Behind a total cover. */
  | { code: 'combat.covered'; detail: { target: string } }
  /** Moves with its mount: it has to dismount first. */
  | { code: 'combat.mounted'; detail: { mount: string } }
  | { code: 'combat.not-mounted'; detail: { id: string } }
  /** Too small to carry the rider, collapsed, or already taken. */
  | { code: 'combat.no-mount'; detail: { id: string } }
  /** A controlled mount only takes the Dash, Disengage and Dodge actions. */
  | { code: 'combat.controlled'; detail: { by: string } }
  | { code: 'combat.out-of-range'; detail: { distance: number; max: number } }
  | { code: 'combat.not-wielded'; detail: { weapon: string } }
  | { code: 'combat.no-free-hand'; detail: { weapon: string } }
  /** It already holds a shield, or has none to put down. */
  | { code: 'combat.shield'; detail: { id: string } }
  | { code: 'combat.no-ammunition'; detail: { weapon: string } }
  | { code: 'combat.no-resource'; detail: { resource: string; left: number } }
  | { code: 'combat.charmed'; detail: { by: string } }
  /** A `loading` weapon was already fired with this action. */
  | { code: 'combat.loading'; detail: { weapon: string } }
  /** Nothing allows this extra attack, or no longer. */
  | { code: 'combat.no-extra'; detail: { extra: 'light' | 'cleave' } }
  /** Only a melee attack knocks out. */
  | { code: 'combat.not-melee'; detail: { weapon: string } }
  | { code: 'combat.not-grappled'; detail: { id: string } }
  | { code: 'combat.untrained'; detail: { skill: Skill } }
  /** Not in dim light nor darkness. */
  | { code: 'combat.lit'; detail: { id: string } }
  /** Nothing it just did allows this. */
  | { code: 'combat.no-follow-up'; detail: { id: string } }
  /** On a map: no room for its new size. */
  | { code: 'combat.no-room'; detail: { id: string } }
  /** On a map: nothing goes there, a wall or the border. */
  | { code: 'combat.blocked'; detail: { x: number; y: number } }
  /** On a map: a creature is in the way, or already there. */
  | { code: 'combat.occupied'; detail: { by: string } }
  /** On a map: no hiding in front of an enemy. */
  | { code: 'combat.in-sight'; detail: { by: string } }
  /** Not grappled, incapacitated nor restrained: nobody ties it up. */
  | { code: 'combat.not-held'; detail: { id: string } }
  /** It sees too little of its target. */
  | { code: 'combat.unseen'; detail: { id: string } }
  /** It would do nothing to this creature. */
  | { code: 'combat.no-effect'; detail: { id: string } }
  /** In a fight, at 0 hit points, or too soon after the last long rest. */
  | {
      code: 'combat.no-rest';
      detail: { id: string; reason: 'downed' | 'fight' | 'rested' };
    }
  /** Not among its cantrips nor its prepared spells. */
  | { code: 'combat.not-prepared'; detail: { spell: string } }
  /** No slot of this level or more, or a lower one was given. */
  | { code: 'combat.no-slot'; detail: { spell: string; level: number } }
  /** A slot was already used to cast a spell in this turn. */
  | { code: 'combat.slot-used'; detail: { id: string } }
  /** Nobody casts in an armor without the training for it. */
  | { code: 'combat.armored'; detail: { armor: string } }
  | {
      code: 'combat.no-component';
      detail: { component: 'verbal' | 'somatic' | 'material' };
    }
  /** Only a spell cast with an action is held for later. */
  | { code: 'combat.not-readied'; detail: { spell: string } }
  | { code: 'combat.too-many-targets'; detail: { count: number; max: number } }
  /** On a map: nothing of this spell is left there. */
  | { code: 'combat.no-area'; detail: { spell: string } }
  /** For the effects of the game. */
  | { code: 'combat.prevented'; detail: { by: string } };
