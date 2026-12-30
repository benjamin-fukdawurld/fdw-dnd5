import type { Spellcasting } from '@fdw-dnd5/character';
import { recoverResources, spendResource } from '@fdw-dnd5/effects';
import {
  highestSpellLevel,
  preparationIssues,
  slotName,
  spellSlots,
  spellSlotsOf,
  type CasterLevel,
  type CasterProgression,
  type PreparationLimits,
  type Spell,
} from '../index.js';

/** The slots, and the lists of prepared spells. */

const counts = (...casters: CasterLevel[]) =>
  spellSlotsOf(spellSlots(casters)).map(
    ({ level, pact, max }) => `${max}x${pact ? 'pact ' : ''}${level}`,
  );
const caster = (
  progression: CasterProgression,
  level: number,
): CasterLevel => ({ progression, level });

describe('the slots', () => {
  it.each([
    [caster('full', 1), ['2x1']],
    [caster('full', 5), ['4x1', '3x2', '2x3']],
    [
      caster('full', 20),
      ['4x1', '3x2', '3x3', '3x4', '3x5', '2x6', '2x7', '1x8', '1x9'],
    ],
    [caster('half', 1), ['2x1']],
    [caster('half', 2), ['2x1']],
    [caster('half', 5), ['4x1', '2x2']],
    [caster('half', 20), ['4x1', '3x2', '3x3', '3x4', '2x5']],
    [caster('pact', 1), ['1xpact 1']],
    [caster('pact', 4), ['2xpact 2']],
    [caster('pact', 10), ['2xpact 5']],
    [caster('pact', 11), ['3xpact 5']],
    [caster('pact', 17), ['4xpact 5']],
  ])('of %j', (one, slots) => {
    expect(counts(one)).toEqual(slots);
  });

  it('add up the levels of all the classes, but not Pact Magic', () => {
    // The example of the rules: ranger 4, sorcerer 3.
    expect(counts(caster('half', 4), caster('full', 3))).toEqual([
      '4x1',
      '3x2',
      '2x3',
    ]);
    // Rounded up once, for the paladin and the ranger together.
    expect(counts(caster('half', 1), caster('half', 1))).toEqual(['2x1']);
    expect(counts(caster('pact', 3), caster('full', 3))).toEqual([
      '4x1',
      '2xpact 2',
      '2x2',
    ]);
    expect(counts()).toEqual([]);
  });

  it('come back with a rest, a short one for Pact Magic', () => {
    const all = spellSlots([caster('pact', 1), caster('full', 1)]);
    const pact = slotName(1, { pact: true });
    const spent = spendResource(spendResource(all, pact), slotName(1), 2);
    const left = (resources: typeof all) =>
      spellSlotsOf({ other: all[pact], ...resources }).map((one) => one.left);
    expect(left(spent)).toEqual([0, 0]);
    const short = recoverResources(spent, 'short-rest', () => 1);
    expect(left(short)).toEqual([1, 0]);
    expect(recoverResources(spent, 'long-rest', () => 1)).toEqual(all);
  });

  it('refuse an impossible level', () => {
    expect(() => spellSlots([caster('full', 21)])).toThrow('full caster: 21');
    expect(() => spellSlots([caster('half', 0)])).toThrow('half caster: 0');
    expect(() => spellSlots([caster('full', 20), caster('half', 2)])).toThrow(
      'Invalid level of caster: 21',
    );
    expect(() => slotName(10)).toThrow('Invalid slot level: 10');
  });

  it.each([
    [caster('full', 4), 2],
    [caster('full', 17), 9],
    [caster('half', 4), 1],
    [caster('half', 17), 5],
    [caster('pact', 7), 4],
  ])('%j prepares spells up to a level', (one, level) => {
    expect(highestSpellLevel(one)).toBe(level);
  });
});

describe('the prepared spells', () => {
  const spell = (id: string, level: number, ...classes: string[]): Spell => ({
    id,
    level,
    school: 'evocation',
    classes,
    range: 60,
    components: {},
  });
  const spells = {
    light: spell('light', 0, 'wizard'),
    sleep: spell('sleep', 1, 'wizard'),
    web: spell('web', 2, 'wizard'),
    bless: spell('bless', 1, 'cleric'),
  };
  const wizard: Spellcasting = {
    id: 'wizard',
    ability: 'intelligence',
    cantrips: ['light'],
    prepared: ['sleep'],
    book: ['sleep', 'web'],
  };
  const issues = (
    wanted: string[],
    limits: Partial<PreparationLimits> = {},
    source = wizard,
  ) =>
    preparationIssues(source, wanted, {
      spells,
      count: 2,
      highest: 2,
      ...limits,
    });

  it('may change within the limits of the class', () => {
    expect(issues(['web', 'sleep'])).toEqual([]);
    expect(issues(['web'], { changes: 1 })).toEqual([]);
    const initiate = { ...wizard, id: 'magic-initiate', book: undefined };
    expect(issues(['bless'], { list: 'cleric' }, initiate)).toEqual([]);
  });

  it('say what is wrong', () => {
    expect(issues(['web'], { changes: 0, highest: 1 })).toEqual([
      { code: 'too-many-changes', count: 1, max: 0 },
      { code: 'too-high', spell: 'web', max: 1 },
    ]);
    expect(issues(['sleep', 'sleep', 'light'])).toEqual([
      { code: 'too-many', count: 3, max: 2 },
      { code: 'twice', spell: 'sleep' },
      { code: 'cantrip', spell: 'light' },
      { code: 'not-in-book', spell: 'light' },
    ]);
    expect(issues(['bless'])).toEqual([
      { code: 'not-on-list', spell: 'bless' },
      { code: 'not-in-book', spell: 'bless' },
    ]);
    expect(() => issues(['wish'])).toThrow('Unknown spell: "wish"');
  });
});
