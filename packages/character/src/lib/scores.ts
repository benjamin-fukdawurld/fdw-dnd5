import type { Ability, AbilityScores } from '@fdw-dnd5/core';
import { rollDice, type Roller } from '@fdw-tgk/dice';

/** The six scores to assign with the standard array. */
export const STANDARD_ARRAY: readonly number[] = [15, 14, 13, 12, 10, 8];

/** What there is to spend with the point cost. */
export const POINT_BUDGET = 27;

/** What each score costs. */
export const POINT_COSTS: Readonly<Record<number, number>> = {
  8: 0,
  9: 1,
  10: 2,
  11: 3,
  12: 4,
  13: 5,
  14: 7,
  15: 9,
};

/**
 * Where the ability scores come from, before the background raises them. Some
 * may still be missing. `free` takes any score, for a game with its own way.
 */
export type ScoreChoice = { scores: Partial<AbilityScores> } & (
  | { method: 'standard-array' | 'point-cost' | 'free' }
  /** `rolls`: the six numbers that `rollScores` gave. */
  | { method: 'rolled'; rolls: number[] }
);

/** What the scores cost in points; throws on one that is not for sale. */
export function pointCost(scores: Partial<AbilityScores>): number {
  return Object.values(scores).reduce((sum, score) => {
    if (!Object.hasOwn(POINT_COSTS, score)) {
      throw new Error(`No point cost for a score of ${score}`);
    }
    return sum + POINT_COSTS[score];
  }, 0);
}

/** Six numbers to assign, each the best three of four d6. */
export function rollScores(roller: Roller): number[] {
  return Array.from({ length: 6 }, () => {
    const { rolls, total } = rollDice('4d6', roller);
    return total - Math.min(...rolls);
  });
}

/** The abilities whose score the method does not allow. */
export function misplacedScores(choice: ScoreChoice): Ability[] {
  const entries = Object.entries(choice.scores) as [Ability, number][];
  const refused = (allowed: (score: number) => boolean) =>
    entries.filter(([, score]) => !allowed(score)).map(([ability]) => ability);

  switch (choice.method) {
    case 'free':
      return refused(
        (score) => Number.isInteger(score) && score >= 1 && score <= 30,
      );
    case 'point-cost':
      return refused((score) => Object.hasOwn(POINT_COSTS, score));
    default: {
      const left = [
        ...(choice.method === 'rolled' ? choice.rolls : STANDARD_ARRAY),
      ];
      return refused((score) => {
        const index = left.indexOf(score);
        if (index >= 0) left.splice(index, 1);
        return index >= 0;
      });
    }
  }
}
