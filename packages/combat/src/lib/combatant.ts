import { maxHitPoints, type Sheet } from '@fdw-dnd5/character';
import {
  createEffect,
  createResource,
  isIncapacitated,
} from '@fdw-dnd5/effects';
import {
  UNARMED_STRIKE,
  createGear,
  type Gear,
  type Weapon,
} from '@fdw-dnd5/equipment';
import { currentSpeed, deniedBy, formOf } from './conditions.js';
import type { Traits } from './definitions.js';
import { hitDiceOf } from './hit-dice.js';
import type {
  Budget,
  Combatant,
  CombatantInput,
  Movement,
  Status,
} from './types.js';

const HANDS = 2;

export function checkCount(name: string, value: number, min = 0): void {
  if (!Number.isInteger(value) || value < min) {
    throw new Error(`Invalid ${name}: ${value}`);
  }
}

/** What a creature may do at the start of its turn. */
export function freshBudget(): Budget {
  return {
    action: true,
    bonusAction: true,
    reaction: true,
    attacks: 0,
    moved: 0,
    dashes: 0,
    interaction: true,
    fired: [],
    light: [],
    lightUsed: false,
    cleave: null,
    followUp: null,
    leapt: false,
  };
}

/** A creature ready to fight, checked. */
export function createCombatant({
  creature,
  gear = createGear(),
  hitPoints,
  deathSaves = false,
  defenses,
  exhaustion = 0,
  speed = 30,
  speeds = {},
  underwater = false,
  shaded = false,
  overloaded = false,
  riding = null,
  attacksPerAction = 1,
  wielded = [],
  ammunition = {},
  effects = [],
  resources = {},
}: CombatantInput): Combatant {
  const { id } = creature;
  checkCount(`hit points of "${id}"`, hitPoints, 1);
  checkCount(`speed of "${id}"`, speed);
  for (const [movement, feet] of Object.entries(speeds)) {
    if (typeof feet === 'number') {
      checkCount(`${movement} speed of "${id}"`, feet);
    }
  }
  checkCount(`attacks of "${id}"`, attacksPerAction, 1);
  checkCount(`exhaustion of "${id}"`, exhaustion);
  if (exhaustion > 5) throw new Error(`"${id}" is dead of exhaustion`);
  for (const [weapon, count] of Object.entries(ammunition)) {
    checkCount(`ammunition of ${weapon}`, count);
  }

  const combatant: Combatant = {
    creature,
    gear,
    hitPoints: { current: hitPoints, max: hitPoints, temporary: 0 },
    deathSaves: deathSaves
      ? { successes: 0, failures: 0, stable: false }
      : null,
    dead: false,
    defenses: {
      resistances: [],
      vulnerabilities: [],
      immunities: [],
      conditions: [],
      ...defenses,
    },
    effects: [...effects],
    resources: { ...resources },
    exhaustion,
    speed,
    speeds: { ...speeds },
    underwater,
    shaded,
    overloaded,
    riding,
    attacksPerAction,
    wielded: [],
    ammunition: { ...ammunition },
    dodging: false,
    budget: freshBudget(),
  };
  return wield(combatant, wielded);
}

/**
 * The combatant of a character, from its sheet: its maximum hit points, its
 * speed, its resistances, its training, its hit dice, and death saving throws.
 * What is given replaces it, the gear and the defenses one by one. The features and the feats
 * found in `traits` give their effects and their resources, and so do the
 * spells that it casts without a slot.
 */
export function combatantOf(
  sheet: Sheet,
  {
    gear,
    defenses,
    traits = {},
    effects = [],
    resources = {},
    ...rest
  }: Partial<Omit<CombatantInput, 'creature' | 'gear'>> & {
    gear?: Partial<Gear>;
    traits?: Traits;
  } = {},
): Combatant {
  const known = [...new Set([...sheet.features, ...sheet.feats])]
    .filter((id) => Object.hasOwn(traits, id))
    .map((id) => ({ id, trait: traits[id] }));
  return createCombatant({
    hitPoints: maxHitPoints(sheet),
    deathSaves: true,
    speed: sheet.speed,
    ...rest,
    effects: [
      ...known.flatMap(({ id, trait }) =>
        trait.effect
          ? [createEffect({ id, source: sheet.id, ...trait.effect(sheet) })]
          : [],
      ),
      ...effects,
    ],
    resources: {
      ...Object.fromEntries(
        known.flatMap(({ id, trait }) =>
          trait.resource ? [[id, createResource(trait.resource(sheet))]] : [],
        ),
      ),
      ...hitDiceOf(sheet.classes),
      ...Object.fromEntries(
        Object.entries(sheet.spellUses).map(([id, max]) => [
          id,
          createResource({
            max,
            recovers: [{ on: 'long-rest', amount: 'all' }],
          }),
        ]),
      ),
      ...resources,
    },
    creature: sheet,
    gear: createGear({ training: sheet.training, ...gear }),
    defenses: { resistances: [...sheet.resistances], ...defenses },
  });
}

/**
 * One of the weapons of a combatant; throws if it has no such weapon. Everyone
 * has an unarmed strike, which their gear may replace by a better one.
 */
export function findWeapon({ creature, gear }: Combatant, id: string): Weapon {
  const weapon = gear.weapons.find((other) => other.id === id);
  if (!weapon && id === UNARMED_STRIKE.id) return UNARMED_STRIKE;
  if (!weapon) throw new Error(`"${creature.id}" has no weapon "${id}"`);
  return weapon;
}

/** The hands that hold neither a weapon nor a shield. */
export function freeHands({
  gear,
  wielded,
}: Pick<Combatant, 'gear' | 'wielded'>): number {
  return HANDS - wielded.length - (gear.shield ? 1 : 0);
}

/**
 * Takes these weapons in hand, in place of the others; throws without enough
 * hands. Whether it takes time is up to the game.
 */
export function wield(
  combatant: Combatant,
  weapons: readonly string[],
): Combatant {
  for (const id of weapons) {
    if (findWeapon(combatant, id).properties.includes('natural')) {
      throw new Error(`"${id}" is not held in hand`);
    }
  }
  const wielding = { ...combatant, wielded: [...weapons] };
  if (freeHands(wielding) < 0) {
    throw new Error(`"${combatant.creature.id}" has only ${HANDS} hands`);
  }
  return wielding;
}

/**
 * The movement left this turn, in feet. What was used with one speed counts
 * for all of them.
 */
export function movementLeft(
  combatant: Combatant,
  movement: Movement = 'walk',
): number {
  const { moved, dashes } = combatant.budget;
  return Math.max(0, currentSpeed(combatant, movement) * (1 + dashes) - moved);
}

/** What the tests read of a combatant. */
export function statusOf(combatant: Combatant): Status {
  const { creature, effects, resources, exhaustion, dodging } = combatant;
  const able = !isIncapacitated(combatant);
  return {
    id: creature.id,
    effects,
    resources,
    type: creature.type ?? 'humanoid',
    senses: formOf(combatant).senses ?? {},
    reaction:
      combatant.budget.reaction &&
      able &&
      !combatant.dead &&
      deniedBy(combatant, 'reaction') === null,
    exhaustion,
    dodging: dodging && able && currentSpeed(combatant) > 0,
  };
}
