import {
  savingThrow,
  skillCheck,
  type Creature,
  type SheetTest,
} from '@fdw-dnd5/character';
import { d20Pipeline } from '@fdw-dnd5/core';
import { loadedRoller } from '@fdw-tgk/dice';
import {
  UNARMED_STRIKE,
  armorClass,
  createGear,
  gearEffect,
  gearSource,
  improvisedWeapon,
  weaponAbility,
  weaponAttack,
  weaponDamage,
  weaponMastery,
  type Armor,
  type Gear,
  type Weapon,
} from '../index.js';

const creature = (strength: number, dexterity: number): Creature => ({
  id: 'mira',
  abilities: {
    strength,
    dexterity,
    constitution: 14,
    intelligence: 10,
    wisdom: 10,
    charisma: 10,
  },
  proficiencyBonus: 2,
  saves: [],
  skills: {},
});

const longsword: Weapon = {
  id: 'longsword',
  category: 'martial',
  ranged: false,
  damage: '1d8',
  damageType: 'slashing',
  properties: [],
  versatile: '1d10',
};
const rapier: Weapon = {
  id: 'rapier',
  category: 'martial',
  ranged: false,
  damage: '1d8',
  damageType: 'piercing',
  properties: ['finesse'],
};
const bow: Weapon = {
  id: 'shortbow',
  category: 'simple',
  ranged: true,
  damage: '1d6',
  damageType: 'piercing',
  properties: ['ammunition', 'two-handed'],
  range: { normal: 80, long: 320 },
};

const leather: Armor = { id: 'leather', category: 'light', base: 11 };
const scale: Armor = {
  id: 'scale-mail',
  category: 'medium',
  base: 14,
  noisy: true,
};
const plate: Armor = {
  id: 'plate',
  category: 'heavy',
  base: 18,
  noisy: true,
};
const shield = { id: 'shield', bonus: 2 };
const trained: Gear['training'] = {
  armor: ['light', 'medium', 'heavy', 'shield'],
  weapons: ['simple', 'martial'],
};

describe('the armor class', () => {
  const total = (dexterity: number, gear: Partial<Gear>) =>
    armorClass(creature(10, dexterity), createGear(gear)).total;

  it('is 10 and the dexterity without armor', () => {
    expect(total(16, {})).toBe(13);
    expect(total(8, {})).toBe(9);
  });

  it('may count otherwise without armor', () => {
    const unarmored: Gear['unarmored'] = {
      base: 10,
      abilities: ['dexterity', 'constitution'],
    };
    expect(total(16, { unarmored })).toBe(15);
    expect(total(16, { unarmored, armor: leather })).toBe(14);
  });

  it.each([
    ['light: all the dexterity', leather, 18, 15],
    ['medium: 2 at most', scale, 18, 16],
    ['medium: a penalty in full', scale, 8, 13],
    ['heavy: no dexterity', plate, 18, 18],
    ['heavy: no penalty', plate, 8, 18],
  ])('%s', (_, armor, dexterity, expected) => {
    expect(total(dexterity, { armor })).toBe(expected);
  });

  it('counts a shield only with the training', () => {
    expect(total(10, { shield })).toBe(10);
    expect(total(10, { shield, training: trained })).toBe(12);
  });

  it('says what it is made of', () => {
    const gear = createGear({
      armor: { ...leather, bonus: 1 },
      shield,
      training: trained,
    });
    expect(armorClass(creature(10, 14), gear)).toEqual({
      total: 16,
      parts: [
        { label: 'leather', value: 11 },
        { label: 'dexterity', value: 2 },
        { label: 'magic armor', value: 1 },
        { label: 'shield', value: 2 },
      ],
    });
  });
});

describe('the ability of a weapon', () => {
  it.each([
    ['melee', longsword, 10, 18, 'strength'],
    ['ranged', bow, 18, 10, 'dexterity'],
    ['finesse, more agile', rapier, 10, 18, 'dexterity'],
    ['finesse, stronger', rapier, 18, 10, 'strength'],
  ])('%s', (_, weapon, strength, dexterity, ability) => {
    expect(weaponAbility(creature(strength, dexterity), weapon)).toBe(ability);
  });
});

describe('a weapon attack', () => {
  const mira = creature(16, 12);

  it('counts the ability, the proficiency and the magic', () => {
    const magic = { ...longsword, bonus: 1 };
    const attack = weaponAttack(
      mira,
      createGear({ training: trained }),
      magic,
      {
        difficulty: 15,
        bonuses: [{ label: 'bless', value: 4 }],
      },
    );
    expect(attack).toMatchObject({
      kind: 'attack',
      creature: 'mira',
      ability: 'strength',
      difficulty: 15,
      weapon: { id: 'longsword' },
      bonuses: [
        { label: 'strength', value: 3 },
        { label: 'proficiency', value: 2 },
        { label: 'magic weapon', value: 1 },
        { label: 'bless', value: 4 },
      ],
    });
  });

  it.each([
    ['nothing', [], 1],
    ['its category', ['martial'], 2],
    ['this weapon', ['longsword'], 2],
    ['another one', ['rapier'], 1],
  ])('trained in %s', (_, weapons, count) => {
    const gear = { training: { armor: [], weapons } };
    expect(weaponAttack(mira, gear, longsword).bonuses).toHaveLength(count);
  });

  it('may use another ability, for the damage too', () => {
    const ability = 'charisma';
    const gear = createGear();
    expect(weaponAttack(mira, gear, longsword, { ability }).ability).toBe(
      ability,
    );
    expect(weaponDamage(mira, longsword, { ability }).bonuses).toEqual([
      { label: 'charisma', value: 0 },
    ]);
  });
});

describe('the kinds of weapons', () => {
  const gear = createGear({ training: trained });
  const labels = (weapon: Weapon) =>
    weaponAttack(creature(16, 12), gear, weapon).bonuses.map(
      ({ label }) => label,
    );

  it('trains everyone in unarmed strikes, no one in improvised weapons', () => {
    const chair = improvisedWeapon('chair', 'bludgeoning');
    expect(labels(UNARMED_STRIKE)).toContain('proficiency');
    expect(labels(chair)).not.toContain('proficiency');
    expect(chair).toMatchObject({ damage: '1d4', range: { long: 60 } });
    expect(improvisedWeapon('table', 'bludgeoning', { damage: '1d6' })).toEqual(
      { ...chair, id: 'table', damage: '1d6' },
    );
  });

  it.each([
    ['a melee one asks for strength', false, 12, 18, ['fog', 'heavy weapon']],
    ['13 is enough', false, 13, 8, ['fog']],
    ['a ranged one asks for dexterity', true, 18, 12, ['fog', 'heavy weapon']],
    ['13 is enough there too', true, 8, 13, ['fog']],
  ])('heavy: %s', (_, ranged, strength, dexterity, disadvantage) => {
    const heavy: Weapon = { ...longsword, ranged, properties: ['heavy'] };
    const situation = { disadvantage: ['fog'] };
    expect(
      weaponAttack(creature(strength, dexterity), gear, heavy, situation)
        .disadvantage,
    ).toEqual(disadvantage);
  });

  it('gives a mastery to who knows it only', () => {
    const sapping: Weapon = { ...longsword, mastery: 'sap' };
    const knows = (...masteries: string[]) => ({
      training: { ...trained, masteries },
    });
    expect(weaponMastery(knows('longsword'), sapping)).toBe('sap');
    expect(weaponMastery(knows('rapier'), sapping)).toBeNull();
    expect(weaponMastery(knows('longsword'), longsword)).toBeNull();
    expect(weaponMastery({ training: trained }, sapping)).toBeNull();
  });
});

describe('the damage', () => {
  const mira = creature(16, 12);

  it('is the die of the weapon and the ability', () => {
    expect(weaponDamage(mira, longsword)).toEqual({
      dice: { count: 1, faces: 8, modifier: 0 },
      type: 'slashing',
      bonuses: [{ label: 'strength', value: 3 }],
    });
  });

  it('takes the bigger die with two hands, if there is one', () => {
    const twoHands = true;
    expect(weaponDamage(mira, longsword, { twoHands }).dice.faces).toBe(10);
    expect(weaponDamage(mira, bow, { twoHands }).dice.faces).toBe(6);
  });

  it('has no ability when it is fixed, except an unarmed strike', () => {
    const blowgun: Weapon = { ...bow, id: 'blowgun', damage: '1' };
    expect(weaponDamage(mira, blowgun)).toMatchObject({
      dice: { count: 0, modifier: 1 },
      bonuses: [],
    });
    expect(weaponDamage(mira, UNARMED_STRIKE)).toEqual({
      dice: { count: 0, faces: 0, modifier: 1 },
      type: 'bludgeoning',
      bonuses: [{ label: 'strength', value: 3 }],
    });
  });

  it('of an extra attack only counts an ability that lowers it', () => {
    const extra = true;
    expect(weaponDamage(mira, longsword, { extra }).bonuses).toEqual([]);
    expect(weaponDamage(creature(8, 8), longsword, { extra }).bonuses).toEqual([
      { label: 'strength', value: -1 },
    ]);
  });

  it('counts the magic', () => {
    const { bonuses } = weaponDamage(mira, { ...bow, bonus: 2 });
    expect(bonuses).toContainEqual({ label: 'magic weapon', value: 2 });
  });
});

describe('the effect of the armor', () => {
  const mira = creature(16, 12);

  /** What gives disadvantage to a test, in this gear. */
  async function disadvantage(gear: Partial<Gear>, test: SheetTest) {
    const pipeline = d20Pipeline<SheetTest>(loadedRoller([10, 10]));
    pipeline.use(gearEffect('mira', createGear(gear)));
    return (await pipeline.run(test)).value.disadvantage;
  }

  it('hinders strength and dexterity without the training', async () => {
    const reason = ['untrained in heavy armor'];
    const gear = { armor: plate };
    const attack = weaponAttack(mira, createGear(), longsword);
    expect(await disadvantage(gear, attack)).toEqual(reason);
    expect(await disadvantage(gear, savingThrow(mira, 'dexterity'))).toEqual(
      reason,
    );
    expect(await disadvantage(gear, savingThrow(mira, 'wisdom'))).toEqual([]);
  });

  it('makes a noisy armor bad for stealth, even with the training', async () => {
    const stealth = skillCheck(mira, 'stealth');
    const training = trained;
    expect(await disadvantage({ armor: scale, training }, stealth)).toEqual([
      'scale-mail',
    ]);
    expect(await disadvantage({ armor: leather, training }, stealth)).toEqual(
      [],
    );
    expect(await disadvantage({ armor: scale }, stealth)).toHaveLength(2);
  });

  it('does nothing without armor, nor to the others', async () => {
    const stealth = skillCheck(mira, 'stealth');
    expect(await disadvantage({}, stealth)).toEqual([]);
    expect(
      await disadvantage({ armor: plate }, { ...stealth, creature: 'goblin' }),
    ).toEqual([]);
  });

  it('is removed by its source', () => {
    const pipeline = d20Pipeline<SheetTest>(loadedRoller([]));
    pipeline.use(gearEffect('mira', createGear({ armor: plate })));
    expect(pipeline.removeBySource(gearSource('goblin'))).toBe(0);
    expect(pipeline.removeBySource(gearSource('mira'))).toBe(1);
  });
});

describe('createGear', () => {
  it.each([
    ['Invalid dice: "d"', { weapons: [{ ...longsword, damage: 'd' }] }],
    ['Invalid dice: "2d"', { weapons: [{ ...longsword, versatile: '2d' }] }],
    ['bonus of longsword', { weapons: [{ ...longsword, bonus: NaN }] }],
    ['armor class of plate', { armor: { ...plate, base: 17.5 } }],
    ['bonus of plate', { armor: { ...plate, bonus: 0.5 } }],
    ['bonus of shield', { shield: { ...shield, bonus: NaN } }],
    ['without armor', { unarmored: { base: NaN, abilities: [] } }],
  ])('refuses: %s', (message, gear: Partial<Gear>) => {
    expect(() => createGear(gear)).toThrow(message);
  });
});
