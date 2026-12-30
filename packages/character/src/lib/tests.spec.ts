import { ABILITIES, d20Pipeline } from '@fdw-dnd5/core';
import { loadedRoller } from '@fdw-tgk/dice';
import {
  SKILLS,
  abilityCheck,
  passiveScore,
  savingThrow,
  skillCheck,
  toolCheck,
  type Creature,
  type SheetTest,
} from '../index.js';

// A monster: no class, its proficiency bonus is given.
const spy: Creature = {
  id: 'spy',
  abilities: {
    strength: 10,
    dexterity: 15,
    constitution: 10,
    intelligence: 12,
    wisdom: 14,
    charisma: 16,
  },
  proficiencyBonus: 2,
  saves: ['dexterity'],
  skills: { stealth: 'expert', perception: 'proficient' },
};

describe('the skills', () => {
  it('are eighteen, each one with an ability', () => {
    expect(Object.keys(SKILLS)).toHaveLength(18);
    expect(ABILITIES).toEqual(
      expect.arrayContaining([...new Set(Object.values(SKILLS))]),
    );
  });
});

describe('a check', () => {
  it('of an ability alone has its modifier', () => {
    expect(abilityCheck(spy, 'dexterity')).toMatchObject({
      kind: 'check',
      creature: 'spy',
      ability: 'dexterity',
      skill: null,
      bonuses: [{ label: 'dexterity', value: 2 }],
    });
  });

  it('with a skill counts the training', () => {
    expect(skillCheck(spy, 'perception').bonuses).toEqual([
      { label: 'wisdom', value: 2 },
      { label: 'proficiency', value: 2 },
    ]);
    expect(skillCheck(spy, 'stealth').bonuses).toEqual([
      { label: 'dexterity', value: 2 },
      { label: 'expertise', value: 4 },
    ]);
    expect(skillCheck(spy, 'arcana').bonuses).toEqual([
      { label: 'intelligence', value: 1 },
    ]);
  });

  it('may use another ability than the usual one', () => {
    const test = skillCheck(spy, 'intimidation', { ability: 'strength' });
    expect(test).toMatchObject({
      ability: 'strength',
      skill: 'intimidation',
      bonuses: [{ label: 'strength', value: 0 }],
    });
  });

  it('adds what the situation brings, after the sheet', () => {
    const test = skillCheck(spy, 'arcana', {
      difficulty: 12,
      advantage: ['help'],
      bonuses: [{ label: 'guidance', value: 3 }],
    });
    expect(test).toMatchObject({ difficulty: 12, advantage: ['help'] });
    expect(test.bonuses.map(({ label }) => label)).toEqual([
      'intelligence',
      'guidance',
    ]);
  });
});

describe('a check with a tool', () => {
  const thief: Creature = { ...spy, tools: ['thieves-tools'] };
  const tools = { id: 'thieves-tools', ability: 'dexterity' } as const;

  it('counts the proficiency of who knows it', () => {
    expect(toolCheck(thief, tools, { difficulty: 15 })).toMatchObject({
      kind: 'check',
      ability: 'dexterity',
      skill: null,
      tool: 'thieves-tools',
      difficulty: 15,
      advantage: [],
      bonuses: [
        { label: 'dexterity', value: 2 },
        { label: 'proficiency', value: 2 },
      ],
    });
    expect(toolCheck(spy, tools).bonuses).toHaveLength(1);
  });

  it('has advantage with a skill known too, and one proficiency', () => {
    const both = toolCheck(thief, tools, {
      skill: 'perception',
      ability: 'wisdom',
      advantage: ['help'],
    });
    expect(both).toMatchObject({
      skill: 'perception',
      advantage: ['help', 'thieves-tools'],
      bonuses: [
        { label: 'wisdom', value: 2 },
        { label: 'proficiency', value: 2 },
      ],
    });
    // The skill alone, then the tool alone.
    const skill = 'stealth';
    expect(toolCheck(spy, tools, { skill })).toMatchObject({
      advantage: [],
      bonuses: [{ value: 2 }, { label: 'expertise', value: 4 }],
    });
    expect(toolCheck(thief, tools, { skill: 'arcana' })).toMatchObject({
      advantage: [],
      bonuses: [{ value: 2 }, { label: 'proficiency', value: 2 }],
    });
  });
});

describe('a saving throw', () => {
  it('counts the proficiency only where there is one', () => {
    expect(savingThrow(spy, 'dexterity')).toMatchObject({
      kind: 'save',
      skill: null,
      bonuses: [
        { label: 'dexterity', value: 2 },
        { label: 'proficiency', value: 2 },
      ],
    });
    expect(savingThrow(spy, 'wisdom').bonuses).toHaveLength(1);
  });
});

it('a test of the sheet runs in the d20 pipeline', async () => {
  const pipeline = d20Pipeline<SheetTest>(loadedRoller([9]));
  const { value } = await pipeline.run(
    skillCheck(spy, 'stealth', { difficulty: 15 }),
  );
  expect(value.skill).toBe('stealth');
  expect(value.result).toMatchObject({ success: true, total: 15 });
});

it('a passive score is worth 5 more or less with advantage', () => {
  expect(passiveScore(spy, 'perception')).toBe(14);
  expect(passiveScore(spy, 'perception', 'advantage')).toBe(19);
  expect(passiveScore(spy, 'perception', 'disadvantage')).toBe(9);
});
