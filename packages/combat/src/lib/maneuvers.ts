import type { Creature, SheetTest } from '@fdw-dnd5/character';
import { abilityModifier, type Ability } from '@fdw-dnd5/core';
import type { ActiveEffect } from '@fdw-dnd5/effects';
import { freeHands } from './combatant.js';
import { findCombatant } from './state.js';
import type { CombatState } from './types.js';

/** What a target must beat against a grapple, a shove or a Topple. */
export function strikeDifficulty(
  { abilities, proficiencyBonus }: Creature,
  ability: Ability = 'strength',
): number {
  return 8 + abilityModifier(abilities[ability]) + proficiencyBonus;
}

/** The effect that grapples a creature: the first one, or that of `by`. */
export function grappleOn(
  { combatants }: Pick<CombatState, 'combatants'>,
  id: string,
  by?: string,
): ActiveEffect | undefined {
  return findCombatant({ combatants }, id).effects.find(
    ({ conditions, source }) =>
      conditions.includes('grappled') && (by === undefined || source === by),
  );
}

/**
 * What it takes to escape a grapple: the `difficulty` in the data of its
 * effect, as the stat block of a monster gives, or that of an unarmed strike.
 */
export function escapeDifficulty(
  { combatants }: Pick<CombatState, 'combatants'>,
  { source, data }: ActiveEffect,
): number {
  if (typeof data['difficulty'] === 'number') return data['difficulty'];
  if (source === null || !Object.hasOwn(combatants, source)) {
    throw new Error('The grapple has no difficulty to escape it');
  }
  return strikeDifficulty(combatants[source].creature);
}

/** The free hands, less those that hold a grappled creature. */
export function handsLeft(
  { combatants }: Pick<CombatState, 'combatants'>,
  id: string,
): number {
  const held = Object.keys(combatants).filter(
    (other) => grappleOn({ combatants }, other, id)?.data['hand'] === true,
  );
  return freeHands(findCombatant({ combatants }, id)) - held.length;
}

/** The test with the highest bonus; the first one of equals. */
export function betterTest(first: SheetTest, second: SheetTest): SheetTest {
  const bonus = ({ bonuses }: SheetTest) =>
    bonuses.reduce((sum, { value }) => sum + value, 0);
  return bonus(second) > bonus(first) ? second : first;
}
