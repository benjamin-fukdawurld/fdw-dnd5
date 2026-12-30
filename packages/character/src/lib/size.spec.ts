import { createCharacter, jumpDistance, levelUp } from '../index.js';
import { sizeGap, sizeOf } from './size.js';

const score = (strength: number) => ({
  abilities: {
    strength,
    dexterity: 10,
    constitution: 10,
    intelligence: 10,
    wisdom: 10,
    charisma: 10,
  },
});

describe('the size', () => {
  it('is medium by default, and compares', () => {
    expect(sizeOf({})).toBe('medium');
    expect(sizeGap({ size: 'huge' }, {})).toBe(2);
    expect(sizeGap({ size: 'tiny' }, { size: 'small' })).toBe(-1);
    expect(sizeGap({}, { size: 'medium' })).toBe(0);
  });

  it('and the senses stay on a sheet that gains a level', () => {
    const fighter = { name: 'fighter', hitDie: 10 } as const;
    const sheet = createCharacter({
      id: 'pip',
      ...score(10),
      classes: [{ ...fighter, level: 1 }],
      size: 'small',
      senses: { darkvision: 60 },
    });
    expect(levelUp(sheet, fighter)).toMatchObject({
      size: 'small',
      senses: { darkvision: 60 },
    });
  });

  it.each([-5, 2.5])('goes with senses that make sense, not %s', (range) => {
    const input = {
      id: 'pip',
      ...score(10),
      classes: [{ name: 'fighter', hitDie: 10, level: 1 } as const],
      senses: { blindsight: range },
    };
    expect(() => createCharacter(input)).toThrow('Invalid blindsight of "pip"');
  });
});

describe('a jump', () => {
  it.each([
    ['long', 15, true, 15],
    ['long', 15, false, 7],
    ['high', 16, true, 6],
    ['high', 17, false, 3],
    ['high', 1, true, 0],
  ] as const)(
    '%s, strength %i, running: %s',
    (kind, strength, running, feet) => {
      expect(jumpDistance(score(strength), kind, { running })).toBe(feet);
    },
  );

  it('is from a standstill by default', () => {
    expect(jumpDistance(score(10), 'long')).toBe(5);
  });
});
