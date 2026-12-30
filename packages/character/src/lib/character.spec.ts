import {
  characterLevel,
  createCharacter,
  levelUp,
  maxHitPoints,
  type CharacterInput,
} from '../index.js';

const fighter = { name: 'fighter', hitDie: 10 } as const;
const wizard = { name: 'wizard', hitDie: 6 } as const;

const input = (rest: Partial<CharacterInput> = {}): CharacterInput => ({
  id: 'mira',
  abilities: {
    strength: 16,
    dexterity: 12,
    constitution: 14,
    intelligence: 13,
    wisdom: 10,
    charisma: 8,
  },
  classes: [{ ...fighter, level: 4 }],
  ...rest,
});

describe('createCharacter', () => {
  it('works out the proficiency bonus from every class', () => {
    expect(createCharacter(input())).toMatchObject({
      proficiencyBonus: 2,
      saves: [],
      skills: {},
    });
    const classes = [
      { ...fighter, level: 4 },
      { ...wizard, level: 5 },
    ];
    const both = createCharacter(input({ classes }));
    expect(characterLevel(both)).toBe(9);
    expect(both.proficiencyBonus).toBe(4);
  });

  it.each([
    ['has no class', []],
    [
      'the same class twice',
      [
        { ...fighter, level: 1 },
        { ...fighter, level: 1 },
      ],
    ],
    ['Invalid level of fighter: 0', [{ ...fighter, level: 0 }]],
    ['Invalid level of fighter: 1.5', [{ ...fighter, level: 1.5 }]],
    ['above level 20: 21', [{ ...fighter, level: 21 }]],
  ])('refuses: %s', (message, classes) => {
    expect(() => createCharacter(input({ classes }))).toThrow(message);
  });

  it('keeps its own copy of what it casts spells with', () => {
    const wizardry = {
      id: 'wizard',
      ability: 'intelligence',
      cantrips: ['light'],
      prepared: [],
    } as const;
    const spellcasting = [{ ...wizardry, cantrips: ['light'], prepared: [] }];
    const caster = createCharacter(input({ spellcasting }));
    expect(caster.spellcasting).toEqual([wizardry]);
    spellcasting[0].cantrips.push('mending');
    expect(caster.spellcasting).toEqual([wizardry]);
    expect(levelUp(caster, fighter).spellcasting).toEqual([wizardry]);
  });

  it('refuses an impossible ability score', () => {
    const abilities = { ...input().abilities, wisdom: 0 };
    expect(() => createCharacter(input({ abilities }))).toThrow(
      'Invalid ability score: 0',
    );
  });
});

describe('levelUp', () => {
  it('goes up in a known class, and the proficiency bonus follows', () => {
    const before = createCharacter(input());
    const after = levelUp(before, fighter);
    expect(after.classes).toEqual([{ ...fighter, level: 5 }]);
    expect(after.proficiencyBonus).toBe(3);
    expect(before.classes[0].level).toBe(4);
  });

  it('opens a new class, after the others', () => {
    const { classes } = levelUp(createCharacter(input()), wizard);
    expect(classes).toEqual([
      { ...fighter, level: 4 },
      { ...wizard, level: 1 },
    ]);
  });

  it('keeps what the game added to the character', () => {
    const mine = { ...createCharacter(input()), alignment: 'good' };
    expect(levelUp(mine, fighter)).toMatchObject({ alignment: 'good' });
  });

  it('keeps the roll of the hit die, in the class that gives it', () => {
    const once = levelUp(createCharacter(input()), { ...fighter, roll: 2 });
    const twice = levelUp(once, { ...wizard, roll: 6 });
    expect(twice.classes).toEqual([
      { ...fighter, level: 5, rolls: { 5: 2 } },
      { ...wizard, level: 1, rolls: { 1: 6 } },
    ]);
    expect(maxHitPoints(twice)).toBe(12 + 3 * 8 + (2 + 2) + (6 + 2));
    expect(levelUp(twice, fighter).classes[0].rolls).toEqual({ 5: 2 });
    for (const roll of [0, 11, 1.5]) {
      expect(() => levelUp(once, { ...fighter, roll })).toThrow(
        'Invalid hit die of fighter at level 6',
      );
    }
  });

  it('refuses another hit die, and level 21', () => {
    const mira = createCharacter(input());
    expect(() => levelUp(mira, { ...fighter, hitDie: 12 })).toThrow(
      'The hit die of fighter is a d10',
    );
    const top = createCharacter(
      input({ classes: [{ ...fighter, level: 20 }] }),
    );
    expect(() => levelUp(top, wizard)).toThrow('above level 20');
  });
});

describe('maxHitPoints', () => {
  const hp = (constitution: number, ...classes: CharacterInput['classes']) =>
    maxHitPoints({
      abilities: { ...input().abilities, constitution },
      classes,
    });

  it('takes the whole die once, then its fixed value', () => {
    expect(hp(14, { ...fighter, level: 1 })).toBe(12);
    expect(hp(14, { ...fighter, level: 4 })).toBe(12 + 3 * 8);
    expect(hp(14, { ...fighter, level: 4 }, { ...wizard, level: 2 })).toBe(
      12 + 3 * 8 + 2 * 6,
    );
  });

  it('gives at least one hit point a level', () => {
    expect(hp(1, { ...wizard, level: 3 })).toBe(3);
  });

  it('adds what a trait gives at each level', () => {
    const dwarf = createCharacter(input({ hitPointsPerLevel: 1 }));
    expect(maxHitPoints(dwarf)).toBe(12 + 3 * 8 + 4);
    expect(maxHitPoints(levelUp(dwarf, fighter))).toBe(12 + 4 * 8 + 5);
    expect(() => createCharacter(input({ hitPointsPerLevel: 0.5 }))).toThrow(
      'Invalid hit points of "mira": 0.5',
    );
  });

  it('keeps how many sizes larger it carries', () => {
    const goliath = createCharacter(input({ carrySizes: 1 }));
    expect(levelUp(goliath, fighter).carrySizes).toBe(1);
    expect(() => createCharacter(input({ carrySizes: 0.5 }))).toThrow(
      'Invalid carrying size of "mira": 0.5',
    );
  });

  it('refuses the roll of a level that has none', () => {
    for (const at of [1, 5]) {
      const classes = [{ ...fighter, level: 4, rolls: { [at]: 3 } }];
      expect(() => createCharacter(input({ classes }))).toThrow(
        `Invalid hit die of fighter at level ${at}: 3`,
      );
    }
  });
});
