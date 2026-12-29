import { ABILITIES, abilityModifier, proficiencyBonus } from '../index.js';

describe('the abilities', () => {
  it('are six', () => {
    expect(new Set(ABILITIES).size).toBe(6);
  });

  it.each([
    [1, -5],
    [8, -1],
    [9, -1],
    [10, 0],
    [11, 0],
    [15, 2],
    [20, 5],
    [30, 10],
  ])('gives a score of %i the modifier %i', (score, modifier) => {
    expect(abilityModifier(score)).toBe(modifier);
  });

  it.each([0, 31, 10.5, NaN])('refuses a score of %s', (score) => {
    expect(() => abilityModifier(score)).toThrow(
      `Invalid ability score: ${score}`,
    );
  });
});

describe('the proficiency bonus', () => {
  it.each([
    [1, 2],
    [4, 2],
    [5, 3],
    [9, 4],
    [13, 5],
    [17, 6],
    [20, 6],
    [30, 9],
  ])('is, at level %i, %i', (level, bonus) => {
    expect(proficiencyBonus(level)).toBe(bonus);
  });

  it.each([0, 31, 1.5])('refuses level %s', (level) => {
    expect(() => proficiencyBonus(level)).toThrow(`Invalid level: ${level}`);
  });
});
