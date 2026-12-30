import {
  UNARMED_STRIKE,
  createGear,
  type Armor,
  type Weapon,
} from '@fdw-dnd5/equipment';
import { ARMORS, ARMOR_NAMES, SHIELDS } from './armors.js';
import { ATTRIBUTION } from './index.js';
import { WEAPONS, WEAPON_NAMES } from './weapons.js';

const weapons: [string, Weapon][] = Object.entries(WEAPONS);
const armors: [string, Armor][] = Object.entries(ARMORS);
const count = <T>(all: [string, T][], test: (item: T) => boolean) =>
  all.filter(([, item]) => test(item)).length;

describe('the weapons', () => {
  it('are all there, by category', () => {
    const kinds = [
      ['simple', false, 10],
      ['simple', true, 4],
      ['martial', false, 18],
      ['martial', true, 6],
    ] as const;
    for (const [category, ranged, expected] of kinds) {
      expect(
        count(weapons, (w) => w.category === category && w.ranged === ranged),
        `${category}, ranged: ${ranged}`,
      ).toBe(expected);
    }
  });

  it.each(weapons)('%s is coherent', (id, weapon) => {
    const { properties, ranged, range, versatile } = weapon;
    expect(weapon.id).toBe(id);
    expect(id).not.toBe(UNARMED_STRIKE.id);
    // Throws on dice it cannot read.
    expect(createGear({ weapons: [weapon] }).weapons).toEqual([weapon]);
    expect(weapon.mastery).toBeDefined();
    const shot = ranged || properties.includes('thrown');
    expect(range !== undefined).toBe(shot);
    if (range) expect(range.long).toBeGreaterThan(range.normal);
    if (versatile) expect(properties).not.toContain('two-handed');
    if (properties.includes('loading')) {
      expect(properties).toContain('ammunition');
    }
  });

  it('have the numbers of the SRD', () => {
    expect(WEAPONS.longsword).toEqual({
      id: 'longsword',
      category: 'martial',
      ranged: false,
      damage: '1d8',
      damageType: 'slashing',
      properties: [],
      versatile: '1d10',
      mastery: 'sap',
    });
    expect(WEAPONS.longbow.range).toEqual({ normal: 150, long: 600 });
    expect(WEAPONS.lance.properties).toContain('mounted');
  });
});

describe('the armors', () => {
  it('are all there, by category', () => {
    for (const [category, expected] of [
      ['light', 3],
      ['medium', 5],
      ['heavy', 4],
    ] as const) {
      expect(count(armors, (a) => a.category === category)).toBe(expected);
    }
    expect(SHIELDS.shield.bonus).toBe(2);
  });

  it.each(armors)('%s is coherent', (id, armor) => {
    expect(armor.id).toBe(id);
    expect(createGear({ armor }).armor).toEqual(armor);
    if (armor.category === 'heavy') expect(armor.noisy).toBe(true);
  });
});

describe('the names', () => {
  it('exist for everything, in both languages, without a double', () => {
    expect(Object.keys(WEAPON_NAMES)).toEqual(Object.keys(WEAPONS));
    expect(Object.keys(ARMOR_NAMES)).toEqual([
      ...Object.keys(ARMORS),
      ...Object.keys(SHIELDS),
    ]);
    const names = [
      ...Object.values(WEAPON_NAMES),
      ...Object.values(ARMOR_NAMES),
    ];
    for (const language of ['en', 'fr'] as const) {
      const all = names.map((name) => name[language]);
      expect(all.every((name) => name.length > 0)).toBe(true);
      expect(new Set(all).size).toBe(all.length);
    }
  });
});

it('gives the attribution that the license asks for', () => {
  expect(ATTRIBUTION).toContain('Creative Commons Attribution 4.0');
});
