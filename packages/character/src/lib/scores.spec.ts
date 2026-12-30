import type { AbilityScores } from '@fdw-dnd5/core';
import { loadedRoller } from '@fdw-tgk/dice';
import {
  EXPERIENCE,
  STANDARD_ARRAY,
  bonusFeatsFor,
  experienceFor,
  levelFor,
  misplacedScores,
  pointCost,
  rollScores,
  startingMoney,
} from '../index.js';

const scores = (...values: number[]): AbilityScores => ({
  strength: values[0],
  dexterity: values[1],
  constitution: values[2],
  intelligence: values[3],
  wisdom: values[4],
  charisma: values[5],
});

describe('the ability scores', () => {
  it('cost points, 27 for the standard array', () => {
    expect(pointCost(scores(...STANDARD_ARRAY))).toBe(27);
    expect(pointCost(scores(8, 8, 8, 8, 8, 8))).toBe(0);
    expect(pointCost({ strength: 15 })).toBe(9);
    expect(() => pointCost({ strength: 16 })).toThrow('a score of 16');
  });

  it('are rolled with four dice, without the lowest', () => {
    const dice = [
      ...[6, 6, 6, 1],
      ...[1, 1, 1, 1],
      ...[2, 5, 3, 4],
      ...[3, 3, 3, 3],
      ...[6, 1, 1, 6],
      ...[4, 5, 6, 4],
    ];
    expect(rollScores(loadedRoller(dice))).toEqual([18, 3, 12, 9, 13, 15]);
  });

  it('come from the method, each number once', () => {
    const array = { method: 'standard-array' } as const;
    expect(
      misplacedScores({ ...array, scores: scores(8, 10, 12, 13, 14, 15) }),
    ).toEqual([]);
    expect(
      misplacedScores({ ...array, scores: { strength: 15, wisdom: 15 } }),
    ).toEqual(['wisdom']);
    expect(
      misplacedScores({
        method: 'rolled',
        rolls: [18, 18, 7, 9, 10, 11],
        scores: scores(18, 18, 7, 9, 10, 12),
      }),
    ).toEqual(['charisma']);
    expect(
      misplacedScores({
        method: 'point-cost',
        scores: { strength: 16, wisdom: 7, charisma: 8 },
      }),
    ).toEqual(['strength', 'wisdom']);
    expect(
      misplacedScores({
        method: 'free',
        scores: scores(30, 1, 0, 31, 10.5, 12),
      }),
    ).toEqual(['constitution', 'intelligence', 'wisdom']);
  });
});

describe('the experience', () => {
  it('gives the level, and the reverse', () => {
    expect(EXPERIENCE).toHaveLength(20);
    EXPERIENCE.forEach((points, index) => {
      expect(levelFor(points)).toBe(index + 1);
      expect(experienceFor(index + 1)).toBe(points);
      if (points > 0) expect(levelFor(points - 1)).toBe(index);
    });
    expect(experienceFor(10)).toBe(64000);
    expect(levelFor(1_000_000)).toBe(20);
  });

  it('gives feats past level 20', () => {
    expect(bonusFeatsFor(0)).toBe(0);
    expect(bonusFeatsFor(384_999)).toBe(0);
    expect(bonusFeatsFor(385_000)).toBe(1);
    expect(bonusFeatsFor(420_000)).toBe(2);
  });

  it('gives money to who starts above level 4', () => {
    const gold = (level: number, roll: number) =>
      startingMoney(level, roll) / 100;
    expect([1, 4, 5, 10].map((level) => gold(level, 2))).toEqual([
      0, 0, 550, 550,
    ]);
    expect([11, 16, 17, 20].map((level) => gold(level, 10))).toEqual([
      7500, 7500, 22_500, 22_500,
    ]);
    for (const roll of [0, 11, 1.5]) {
      expect(() => startingMoney(5, roll)).toThrow('Invalid roll of a d10');
    }
  });

  it('refuses what does not exist', () => {
    for (const level of [0, 21, 1.5]) {
      expect(() => experienceFor(level)).toThrow('Invalid level');
    }
    expect(() => levelFor(-1)).toThrow('Invalid experience: -1');
    expect(() => bonusFeatsFor(0.5)).toThrow('Invalid experience: 0.5');
  });
});
