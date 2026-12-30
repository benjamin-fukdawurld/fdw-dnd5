import { MAX_LEVEL } from './character.js';

/** The experience points that each level takes, from level 1. */
export const EXPERIENCE: readonly number[] = [
  0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000,
  120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000,
];

const BONUS_FEAT = 30000;

function checkExperience(points: number): void {
  if (!Number.isInteger(points) || points < 0) {
    throw new Error(`Invalid experience: ${points}`);
  }
}

/** The experience that a character of this level has at least. */
export function experienceFor(level: number): number {
  if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL) {
    throw new Error(`Invalid level: ${level}`);
  }
  return EXPERIENCE[level - 1];
}

/** The level that this experience allows, all classes together. */
export function levelFor(points: number): number {
  checkExperience(points);
  return EXPERIENCE.filter((needed) => needed <= points).length;
}

/**
 * The feats that a character may gain past level 20, one for every 30,000
 * points: an option of the game master.
 */
export function bonusFeatsFor(points: number): number {
  checkExperience(points);
  const extra = points - EXPERIENCE[MAX_LEVEL - 1];
  return Math.max(0, Math.floor(extra / BONUS_FEAT));
}

/** The first level, a fixed amount, and what the die is multiplied by. */
const STARTING_MONEY = [
  [17, 2_000_000, 25_000],
  [11, 500_000, 25_000],
  [5, 50_000, 2_500],
] as const;

/**
 * What a character that starts at a higher level may have on top of its
 * equipment, in copper pieces, from the roll of a d10.
 */
export function startingMoney(level: number, roll: number): number {
  if (!Number.isInteger(roll) || roll < 1 || roll > 10) {
    throw new Error(`Invalid roll of a d10: ${roll}`);
  }
  const row = STARTING_MONEY.find(([from]) => level >= from);
  return row ? row[1] + roll * row[2] : 0;
}
