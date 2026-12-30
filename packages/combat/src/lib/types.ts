import type { Creature, SheetTest, Situation } from '@fdw-dnd5/character';
import type { Ability, Bonus } from '@fdw-dnd5/core';
import type { ActiveEffect, Condition, Resources } from '@fdw-dnd5/effects';
import type { DamageType, Gear, Weapon } from '@fdw-dnd5/equipment';
import type { Dice } from '@fdw-tgk/dice';
import type { TurnEvents, TurnState } from '@fdw-tgk/turn';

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
}

export type Cost = 'action' | 'bonusAction' | 'reaction';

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
  /** How many attacks one Attack action gives. */
  attacksPerAction: number;
  /** The ids of the weapons in hand. */
  wielded: string[];
  /** What is left to shoot, by id of weapon. */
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
  effects: ActiveEffect[];
  resources: Resources;
  /** Whether it can use a reaction now. */
  reaction: boolean;
  exhaustion: number;
  /** Whether the Dodge action still counts. */
  dodging: boolean;
}

/** Something used up while a roll was being resolved. */
export type Spending = { creature: string } & (
  { cost: Cost } | { resource: string; amount: number }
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
  target: (Status & { distance: number }) | null;
  weapon: Weapon | null;
  purpose: 'initiative' | 'death-save' | null;
}

export interface DamagePart {
  dice: Dice;
  type: DamageType;
  bonuses: Bonus[];
  /** Thrown by the pipeline, unless given: one roll may hurt several targets. */
  rolls: number[];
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
  parts: DamagePart[];
  /** What halves the damage, as a successful save. Each one does. */
  halved: string[];
  defenses: Omit<Defenses, 'conditions'>;
  /** Resistant to every type, as when petrified. */
  resistsAll: boolean;
  /** `null` until it is resolved. */
  result: DamageResult | null;
}

export interface DamageRequest {
  target: string;
  attacker?: string | null;
  critical?: boolean;
  halved?: string[];
  parts: {
    dice: Dice | string;
    type: DamageType;
    bonuses?: Bonus[];
    rolls?: number[];
  }[];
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
  /** With both hands, for a versatile weapon. */
  twoHands?: boolean;
  /** Replaces the usual ability of the weapon. */
  ability?: Ability;
  /** Its difficulty replaces the armor class, for a target under cover. */
  situation?: Situation;
}

/** An attack in progress. Plain data. */
export interface Attack {
  request: AttackRequest;
  /** Beyond the reach: the weapon leaves the hand. */
  thrown: boolean;
  test: CombatTest | null;
  /** `null` until it hits. */
  damage: Damage | null;
}

export type CombatEvents = TurnEvents & {
  'combat.damaged': { id: string; amount: number };
  /** With the hit points really gained. */
  'combat.healed': { id: string; amount: number };
  /** Fell to 0 hit points without dying. */
  'combat.downed': { id: string };
  'combat.died': { id: string };
};

/** The state of a fight. Plain data; a game may add its own fields. */
export interface CombatState extends TurnState<CombatEvents> {
  combatants: Record<string, Combatant>;
  /** What is being resolved, for the effects to read; all `null` in between. */
  pending: {
    attack: Attack | null;
    test: CombatTest | null;
    damage: Damage | null;
    healing: Healing | null;
  };
}

/** Why an action is not possible. */
export type CombatRefusal =
  | { code: 'combat.not-its-turn'; detail: { id: string } }
  | { code: 'combat.incapacitated'; detail: { id: string } }
  | { code: 'combat.dead'; detail: { id: string } }
  | { code: 'combat.spent'; detail: { cost: Cost } }
  | { code: 'combat.no-movement'; detail: { needed: number; left: number } }
  | { code: 'combat.out-of-range'; detail: { distance: number; max: number } }
  | { code: 'combat.not-wielded'; detail: { weapon: string } }
  | { code: 'combat.no-free-hand'; detail: { weapon: string } }
  | { code: 'combat.no-ammunition'; detail: { weapon: string } }
  | { code: 'combat.no-resource'; detail: { resource: string; left: number } }
  | { code: 'combat.charmed'; detail: { by: string } }
  /** For the effects of the game. */
  | { code: 'combat.prevented'; detail: { by: string } };
