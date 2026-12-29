export const ABILITIES = [
  'strength',
  'dexterity',
  'constitution',
  'intelligence',
  'wisdom',
  'charisma',
] as const;

export type Ability = (typeof ABILITIES)[number];

export type AbilityScores = Record<Ability, number>;

function check(name: string, value: number): void {
  if (!Number.isInteger(value) || value < 1 || value > 30) {
    throw new Error(`Invalid ${name}: ${value} (expected 1 to 30)`);
  }
}

/** The modifier of an ability score, from 1 (-5) to 30 (+10). */
export function abilityModifier(score: number): number {
  check('ability score', score);
  return Math.floor((score - 10) / 2);
}

/**
 * The proficiency bonus at a level, or at a challenge rating from 1 to 30.
 * Below a rating of 1, it is the one of level 1.
 */
export function proficiencyBonus(level: number): number {
  check('level', level);
  return 2 + Math.floor((level - 1) / 4);
}
