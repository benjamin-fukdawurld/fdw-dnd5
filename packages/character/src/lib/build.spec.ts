import type { AbilityScores } from '@fdw-dnd5/core';
import {
  canMulticlass,
  createBuild,
  maxHitPoints,
  pick,
  resolveBuild,
  type Build,
  type Catalog,
  type Choice,
  type Resolution,
  type Sheet,
} from '../index.js';

// A small world, to see each rule alone.
const feat: Choice = { id: 'feat', kind: 'feat' };
const catalog: Catalog = {
  common: {
    languages: ['common'],
    choices: [{ id: 'language', kind: 'language', from: ['common', 'elvish'] }],
  },
  species: {
    stout: {
      id: 'stout',
      size: 'small',
      speed: 25,
      senses: { darkvision: 60 },
      hitPointsPerLevel: 1,
      resistances: ['poison'],
      features: ['stubborn'],
      levels: { 3: { features: ['wings'], speed: 35 } },
    },
    changeling: {
      id: 'changeling',
      senses: { darkvision: 60 },
      choices: [
        {
          id: 'line',
          kind: 'option',
          options: {
            night: {
              senses: { darkvision: 120 },
              choices: [{ id: 'gift', kind: 'skill', from: ['stealth'] }],
            },
            day: { speed: 40 },
          },
        },
        { id: 'origin-feat', kind: 'feat', categories: ['origin'] },
      ],
    },
  },
  backgrounds: {
    guard: {
      id: 'guard',
      skills: ['athletics'],
      tools: ['dice'],
      choices: [
        {
          id: 'abilities',
          kind: 'ability',
          count: 3,
          each: 2,
          from: ['strength', 'dexterity', 'constitution'],
        },
      ],
    },
    scholar: {
      id: 'scholar',
      feats: [{ id: 'dabbler', picks: { list: 'red' } }],
    },
  },
  classes: {
    warrior: {
      id: 'warrior',
      hitDie: 10,
      primary: [['strength', 'dexterity']],
      saves: ['strength'],
      armor: ['light', 'heavy'],
      weapons: ['martial'],
      choices: [
        {
          id: 'skills',
          kind: 'skill',
          count: 2,
          from: ['athletics', 'survival', 'perception'],
        },
      ],
      multiclass: { armor: ['light'] },
      levels: {
        1: { features: ['style'] },
        2: { choices: [feat] },
        3: { choices: [feat] },
        4: { choices: [feat] },
      },
    },
    mage: {
      id: 'mage',
      hitDie: 6,
      primary: [['intelligence'], ['wisdom']],
      saves: ['wisdom'],
      weapons: ['simple'],
      multiclass: { choices: [{ id: 'kit', kind: 'tool' }] },
    },
  },
  feats: {
    dabbler: {
      id: 'dabbler',
      category: 'origin',
      repeatable: { distinct: 'list' },
      choices: [
        { id: 'list', kind: 'option', options: { red: {}, blue: {} } },
        { id: 'extra', kind: 'option', options: { a: {}, b: {} } },
      ],
    },
    skilled: {
      id: 'skilled',
      category: 'origin',
      repeatable: true,
      choices: [{ id: 'any', kind: 'proficiency', count: 2 }],
    },
    tough: { id: 'tough', category: 'origin', hitPointsPerLevel: 2 },
    raise: {
      id: 'raise',
      category: 'general',
      requires: { level: 3 },
      repeatable: true,
      choices: [{ id: 'abilities', kind: 'ability', count: 2, each: 2 }],
    },
    grip: {
      id: 'grip',
      category: 'general',
      requires: { abilities: ['charisma'] },
    },
    duel: {
      id: 'duel',
      category: 'fighting-style',
      requires: { feature: 'style' },
    },
    spell: {
      id: 'spell',
      category: 'general',
      requires: { feature: 'casting' },
    },
  },
  tools: ['dice', 'lute'],
  languages: ['common', 'elvish', 'orc'],
  spells: {
    spark: { level: 0, classes: ['mage'] },
    glow: { level: 0, classes: ['mage', 'priest'] },
    mend: { level: 0, classes: ['priest'] },
    shield: { level: 1, classes: ['mage'] },
    sleep: { level: 1, classes: ['mage'] },
    storm: { level: 3, classes: ['mage'] },
  },
};

const array: AbilityScores = {
  strength: 15,
  dexterity: 14,
  constitution: 13,
  intelligence: 12,
  wisdom: 10,
  charisma: 8,
};
const levels = (...classes: string[]) => classes.map((id) => ({ class: id }));
const build = (more: Partial<Build> = {}): Build =>
  createBuild({
    id: 'mira',
    abilities: { method: 'standard-array', scores: array },
    species: 'stout',
    background: 'guard',
    levels: levels('warrior'),
    ...more,
  });
const resolve = (value: Build) => resolveBuild(value, catalog);
const choice = ({ choices }: Resolution, path: string) => {
  const found = choices.find((other) => other.path === path);
  if (!found) throw new Error(`No choice at ${path}`);
  return found;
};
const sheetOf = ({ sheet }: Resolution): Sheet => {
  if (!sheet) throw new Error('No sheet');
  return sheet;
};

const RAISE = 'background/guard/abilities';
const SKILLS = 'class/warrior/1/skills';

describe('a build, step by step', () => {
  it('starts with everything to decide', () => {
    const empty = resolve(createBuild({ id: 'mira' }));
    expect(empty).toMatchObject({
      sheet: null,
      missing: ['abilities', 'species', 'background', 'class'],
      issues: [],
      unused: [],
      complete: false,
    });
    expect(empty.choices).toEqual([
      {
        path: 'common/language',
        kind: 'language',
        count: 1,
        left: 1,
        options: ['elvish'],
        picked: [],
      },
    ]);
  });

  it('says what is left, then is complete', () => {
    let mira = build();
    const first = resolve(mira);
    expect(first.missing).toEqual([]);
    expect(first.complete).toBe(false);
    expect(first.choices.map(({ path, left }) => [path, left])).toEqual([
      ['common/language', 1],
      [RAISE, 3],
      [SKILLS, 2],
    ]);
    // Athletics comes from the background.
    expect(choice(first, SKILLS).options).toEqual(['survival', 'perception']);

    mira = pick(mira, 'common/language', 'elvish');
    mira = pick(mira, RAISE, 'strength', 'strength', 'constitution');
    mira = pick(mira, SKILLS, 'survival');
    expect(choice(resolve(mira), SKILLS)).toMatchObject({
      left: 1,
      options: ['survival', 'perception'],
      picked: ['survival'],
    });
    expect(resolve(mira).complete).toBe(false);
    mira = pick(mira, SKILLS, 'survival', 'perception');

    const done = resolve({ ...mira, alignment: 'neutral-good' });
    expect(done).toMatchObject({ complete: true, issues: [], unused: [] });
    expect(sheetOf(done)).toEqual({
      id: 'mira',
      abilities: { ...array, strength: 17, constitution: 14 },
      proficiencyBonus: 2,
      saves: ['strength'],
      skills: {
        athletics: 'proficient',
        survival: 'proficient',
        perception: 'proficient',
      },
      classes: [{ name: 'warrior', hitDie: 10, level: 1 }],
      size: 'small',
      senses: { darkvision: 60 },
      hitPointsPerLevel: 1,
      species: 'stout',
      background: 'guard',
      alignment: 'neutral-good',
      tools: ['dice'],
      languages: ['common', 'elvish'],
      speed: 25,
      resistances: ['poison'],
      training: { armor: ['light', 'heavy'], weapons: ['martial'] },
      feats: [],
      features: ['stubborn', 'style'],
      raised: {},
      spellUses: {},
      items: {},
      money: 0,
    });
    expect(maxHitPoints(sheetOf(done))).toBe(10 + 2 + 1);
  });

  it('starts with what its origin and its first class give', () => {
    const kit: Choice = {
      id: 'equipment',
      kind: 'option',
      options: {
        a: {
          items: { rope: 1, dart: 5 },
          itemsPicked: ['class/smith/1/tool'],
          money: 300,
        },
        b: { money: 5000 },
      },
    };
    const smith = {
      id: 'smith',
      hitDie: 8,
      primary: [],
      // Before the tool that it refers to.
      choices: [kit, { id: 'tool', kind: 'tool' }],
      multiclass: {},
    } as const;
    const rich: Catalog = {
      ...catalog,
      species: { porter: { id: 'porter', carrySizes: 1 } },
      backgrounds: { sailor: { id: 'sailor', items: { rope: 2 }, money: 50 } },
      classes: { ...catalog.classes, smith },
      tools: ['hammer', 'dice'],
    };
    let mira = build({
      species: 'porter',
      background: 'sailor',
      levels: levels('smith'),
    });
    mira = pick(mira, 'class/smith/1/equipment', 'a');
    const before = sheetOf(resolveBuild(mira, rich));
    expect(before).toMatchObject({ items: { rope: 3, dart: 5 }, money: 350 });
    expect(before.items).not.toHaveProperty('hammer');
    expect(before.carrySizes).toBe(1);

    mira = pick(mira, 'class/smith/1/tool', 'hammer');
    const { items } = sheetOf(resolveBuild(mira, rich));
    expect(items).toEqual({ rope: 3, dart: 5, hammer: 1 });
    mira = pick(mira, 'class/smith/1/equipment', 'b');
    const gold = sheetOf(resolveBuild(mira, rich));
    expect(gold).toMatchObject({ items: { rope: 2 }, money: 5050 });

    // A second class gives none.
    const second = build({ ...mira, levels: levels('warrior', 'smith') });
    expect(sheetOf(resolveBuild(second, rich)).money).toBe(50);
  });

  it('changes neither the build nor the catalog', () => {
    const before = structuredClone(catalog);
    const mira = build({ levels: levels('warrior', 'warrior', 'mage') });
    const copy = structuredClone(mira);
    resolve(mira);
    expect(mira).toEqual(copy);
    expect(catalog).toEqual(before);
    expect(pick(mira, 'x', 'y').picks).toEqual({ x: ['y'] });
    expect(mira.picks).toEqual({});
  });

  it('gives a sheet without a species, at the usual speed', () => {
    const result = resolve(build({ species: null, background: null }));
    expect(result.missing).toEqual(['species', 'background']);
    expect(sheetOf(result)).toMatchObject({ speed: 30, species: null });
    expect(sheetOf(result).size).toBeUndefined();
  });

  it('does without what everyone has', () => {
    const { choices } = resolveBuild(createBuild({ id: 'mira' }), {
      ...catalog,
      common: undefined,
    });
    expect(choices).toEqual([]);
  });

  it.each([
    [{ species: 'cat' }, 'Unknown species "cat"'],
    [{ background: 'cat' }, 'Unknown background "cat"'],
    [{ levels: levels('toString') }, 'Unknown class "toString"'],
  ])('throws on what the catalog does not have: %o', (more, message) => {
    expect(() => resolve(build(more))).toThrow(message);
  });
});

describe('the picks', () => {
  const issues = (path: string, ...options: string[]) =>
    resolve(pick(build(), path, ...options)).issues.map(
      ({ code, value }) => `${code}: ${value}`,
    );

  it('are checked one by one, and the good ones count', () => {
    expect(issues(SKILLS, 'arcana')).toEqual(['not-offered: arcana']);
    expect(issues(SKILLS, 'athletics')).toEqual(['already-known: athletics']);
    expect(issues(SKILLS, 'survival', 'survival')).toEqual([
      'already-known: survival',
    ]);
    expect(issues('common/language', 'common')).toEqual([
      'already-known: common',
    ]);
    const result = resolve(pick(build(), SKILLS, 'arcana', 'survival'));
    expect(choice(result, SKILLS)).toMatchObject({
      left: 1,
      picked: ['survival'],
    });
    expect(result.issues[0].path).toBe(SKILLS);
  });

  it('raise an ability by 2 at most, or three by 1', () => {
    expect(issues(RAISE, 'strength', 'strength', 'strength')).toEqual([
      'already-known: strength',
    ]);
    expect(issues(RAISE, 'strength', 'dexterity', 'constitution')).toEqual([]);
    expect(
      issues(RAISE, 'strength', 'strength', 'dexterity', 'dexterity'),
    ).toEqual(['too-many: dexterity']);
    expect(issues(RAISE, 'wisdom')).toEqual(['not-offered: wisdom']);
  });

  it('stop at the maximum of the ability', () => {
    const scores = { ...array, strength: 20, dexterity: 19, constitution: 20 };
    const strong = build({ abilities: { method: 'free', scores } });
    const offered = choice(resolve(strong), RAISE);
    // One point is all that can still be used.
    expect(offered).toMatchObject({ count: 1, options: ['dexterity'] });
    const { issues } = resolve(pick(strong, RAISE, 'dexterity', 'dexterity'));
    expect(issues).toEqual([
      { path: RAISE, code: 'at-maximum', value: 'dexterity' },
    ]);
  });

  it('of an option open what it gives, after it', () => {
    const base = build({ species: 'changeling' });
    const line = 'species/changeling/line';
    const night = resolve(pick(base, line, 'night'));
    expect(sheetOf(night).senses).toEqual({ darkvision: 120 });
    expect(choice(night, `${line}/night/gift`).options).toEqual(['stealth']);
    const day = resolve(pick(base, line, 'day'));
    expect(sheetOf(day)).toMatchObject({
      speed: 40,
      senses: { darkvision: 60 },
    });
    expect(resolve(pick(base, line, 'day', 'day')).issues).toEqual([
      { path: line, code: 'already-known', value: 'day' },
    ]);
  });

  it('that nothing asks for any more are kept aside', () => {
    const mira = pick(
      build({ species: 'changeling' }),
      'species/changeling/line',
      'day',
    );
    expect(resolve(mira).unused).toEqual([]);
    const other = resolve({ ...mira, species: 'stout' });
    expect(other.unused).toEqual(['species/changeling/line']);
    expect(other.issues).toEqual([]);
  });
});

describe('the scores and the experience of a build', () => {
  it('are missing until all six are there', () => {
    const result = resolve(
      build({
        abilities: { method: 'standard-array', scores: { strength: 15 } },
        levels: levels('warrior', 'mage'),
      }),
    );
    expect(result).toMatchObject({ sheet: null, missing: ['abilities'] });
    // Nothing is held against scores that are not there.
    expect(result.issues).toEqual([]);
    expect(choice(result, 'class/mage/1/kit').options).toEqual(['lute']);
  });

  it('come from the method, within its budget', () => {
    const point = (scores: AbilityScores) =>
      resolve(build({ abilities: { method: 'point-cost', scores } })).issues;
    expect(point(array)).toEqual([]);
    expect(point({ ...array, charisma: 9 })).toEqual([
      { path: 'abilities', code: 'over-budget', value: '28' },
    ]);
    expect(point({ ...array, charisma: 18 })).toEqual([
      { path: 'abilities', code: 'impossible-score', value: 'charisma' },
    ]);
  });

  it('allow the level, unless the game master decides', () => {
    const two = levels('warrior', 'warrior');
    expect(resolve(build({ levels: two })).issues).toEqual([]);
    expect(resolve(build({ levels: two, experience: 300 })).issues).toEqual([]);
    expect(resolve(build({ levels: two, experience: 299 })).issues).toEqual([
      { path: 'experience', code: 'not-enough-experience', value: '299' },
    ]);
  });
});

describe('the levels', () => {
  it('give what the class and the species have there', () => {
    const at = (count: number) =>
      sheetOf(
        resolve(build({ levels: levels(...Array(count).fill('warrior')) })),
      );
    expect(at(2)).toMatchObject({ speed: 25, features: ['stubborn', 'style'] });
    expect(at(3)).toMatchObject({
      speed: 35,
      features: ['stubborn', 'style', 'wings'],
      proficiencyBonus: 2,
    });
    expect(at(5).proficiencyBonus).toBe(3);
    expect(() => at(21)).toThrow('above level 20');
  });

  it('take the roll of the hit die, or its fixed value', () => {
    const rolled = build({
      levels: [
        { class: 'warrior' },
        { class: 'warrior', roll: 1 },
        { class: 'warrior' },
      ],
    });
    const sheet = sheetOf(resolve(rolled));
    expect(sheet.classes[0].rolls).toEqual({ 2: 1 });
    // 13 of constitution, and 1 for each level from the species.
    expect(maxHitPoints(sheet)).toBe(10 + 1 + (1 + 1) + (6 + 1) + 3);
    expect(() =>
      resolve(build({ levels: [{ class: 'warrior', roll: 4 }] })),
    ).toThrow('Invalid hit die of warrior at level 1: 4');
  });

  it('in another class give its own proficiencies', () => {
    const scores = { ...array, wisdom: 13, intelligence: 13 };
    const result = resolve(
      build({
        abilities: { method: 'free', scores },
        levels: levels('mage', 'warrior'),
      }),
    );
    expect(result.issues).toEqual([]);
    expect(sheetOf(result)).toMatchObject({
      saves: ['wisdom'],
      training: { armor: ['light'], weapons: ['simple'] },
      features: ['stubborn', 'style'],
    });
    expect(result.choices.map(({ path }) => path)).not.toContain(SKILLS);
  });

  it('in another class ask for 13 in the abilities of both', () => {
    expect(
      resolve(build({ levels: levels('warrior', 'mage') })).issues,
    ).toEqual([{ path: 'levels/2', code: 'prerequisite', value: 'mage' }]);
    const weak = { ...array, strength: 10, dexterity: 10 };
    const result = resolve(
      build({
        abilities: { method: 'free', scores: weak },
        levels: levels('mage', 'warrior', 'mage'),
      }),
    );
    expect(result.issues.map(({ value }) => value)).toEqual([
      'mage',
      'warrior',
    ]);
    expect(canMulticlass(array, catalog.classes['warrior'])).toBe(true);
    expect(canMulticlass(weak, catalog.classes['warrior'])).toBe(false);
  });
});

describe('the feats', () => {
  const at = (level: number, ...path: string[]) =>
    ['class/warrior', level, 'feat', ...path].join('/');
  const warrior = (count: number, more: Partial<Build> = {}) =>
    build({ levels: levels(...Array(count).fill('warrior')), ...more });

  it('are offered to who has what they require', () => {
    expect(choice(resolve(warrior(2)), at(2)).options).toEqual([
      'dabbler',
      'skilled',
      'tough',
      'duel',
    ]);
    expect(choice(resolve(warrior(3)), at(3)).options).toContain('raise');
    const { issues } = resolve(pick(warrior(2), at(2), 'raise'));
    expect(issues).toEqual([
      { path: at(2), code: 'prerequisite', value: 'raise' },
    ]);
    const charming = { ...array, charisma: 13 };
    const able = warrior(2, {
      abilities: { method: 'free', scores: charming },
    });
    expect(choice(resolve(able), at(2)).options).toContain('grip');
  });

  it('are judged at the level that gives them', () => {
    // Charisma reaches 13 at level 3: in time for level 4, not for level 2.
    let mira = warrior(4, {
      abilities: { method: 'free', scores: { ...array, charisma: 11 } },
    });
    mira = pick(mira, at(3), 'raise');
    mira = pick(mira, at(3, 'raise', 'abilities'), 'charisma', 'charisma');
    const result = resolve(mira);
    expect(sheetOf(result).abilities.charisma).toBe(13);
    expect(choice(result, at(2)).options).not.toContain('grip');
    expect(choice(result, at(4)).options).toContain('grip');
  });

  it('are taken once, unless they say otherwise', () => {
    const twice = (id: string) =>
      resolve(pick(pick(warrior(3), at(2), id), at(3), id));
    expect(twice('tough').issues).toEqual([
      { path: at(3), code: 'already-known', value: 'tough' },
    ]);
    const skilled = twice('skilled');
    expect(skilled.issues).toEqual([]);
    expect(sheetOf(skilled).feats).toEqual(['skilled', 'skilled']);
    expect(maxHitPoints(sheetOf(twice('tough')))).toBe(
      10 + 1 + 2 * (6 + 1) + 3 * (1 + 2),
    );
  });

  it('taken again may ask for another answer', () => {
    // The background gives the first one, with the red list.
    const mira = pick(warrior(3, { background: 'scholar' }), at(2), 'dabbler');
    const list = at(2, 'dabbler', 'list');
    const result = resolve(mira);
    expect(sheetOf(result).feats).toEqual(['dabbler', 'dabbler']);
    const paths = result.choices.map(({ path }) => path);
    expect(paths).toContain('background/scholar/dabbler/extra');
    expect(paths).not.toContain('background/scholar/dabbler/list');
    expect(choice(result, list).options).toEqual(['blue']);
    expect(choice(result, at(2, 'dabbler', 'extra')).options).toEqual([
      'a',
      'b',
    ]);
    expect(resolve(pick(mira, list, 'red')).issues).toEqual([
      { path: list, code: 'already-known', value: 'red' },
    ]);
    // No list is left for a third one.
    expect(choice(result, at(3)).options).not.toContain('dabbler');
  });

  it('mix skills and tools', () => {
    const mira = pick(warrior(2), at(2), 'skilled');
    const any = at(2, 'skilled', 'any');
    expect(choice(resolve(mira), any).options).toContain('lute');
    expect(choice(resolve(mira), any).options).not.toContain('dice');
    const sheet = sheetOf(resolve(pick(mira, any, 'arcana', 'lute')));
    expect(sheet.tools).toEqual(['dice', 'lute']);
    expect(sheet.skills.arcana).toBe('proficient');
  });

  it('may be a gift of the game master, after the levels', () => {
    const gift = resolve(build({ bonusFeats: 2 }));
    expect(gift.choices.slice(-2).map(({ path }) => path)).toEqual([
      'bonus/1/feat',
      'bonus/2/feat',
    ]);
  });
});

describe('the spells of a build', () => {
  const ability: Choice = {
    id: 'ability',
    kind: 'option',
    options: {
      wisdom: { spells: { id: 'gift', ability: 'wisdom' } },
      charisma: { spells: { id: 'gift', ability: 'charisma' } },
    },
  };
  const gifted: Catalog = {
    ...catalog,
    species: {
      fey: {
        id: 'fey',
        choices: [
          {
            id: 'line',
            kind: 'option',
            options: {
              moon: {
                spells: { id: 'gift', cantrips: ['glow'] },
                levels: {
                  1: { features: ['moonlit'] },
                  3: {
                    spells: {
                      id: 'gift',
                      prepared: { sleep: 1, storm: 'proficiency-bonus' },
                    },
                  },
                },
              },
            },
          },
          ability,
        ],
      },
    },
    feats: {
      ...catalog.feats,
      adept: {
        id: 'adept',
        category: 'general',
        levels: { 2: { features: ['deeper'] }, 9: { features: ['deepest'] } },
        choices: [
          {
            id: 'cantrips',
            kind: 'spell',
            to: 'gift',
            list: 'mage',
            level: 0,
            count: 2,
          },
          {
            id: 'spell',
            kind: 'spell',
            to: 'gift',
            list: 'mage',
            level: 1,
            uses: 1,
          },
          { id: 'more', kind: 'spell', to: 'gift', list: 'mage', level: 1 },
        ],
      },
    },
  };
  const fey = (count: number, picks: Build['picks'] = {}) =>
    resolveBuild(
      build({
        species: 'fey',
        levels: levels(...Array<string>(count).fill('warrior')),
        picks: { 'species/fey/line': ['moon'], ...picks },
      }),
      gifted,
    );
  const wise = { 'species/fey/ability': ['wisdom'] };

  it('wait for their ability', () => {
    const sheet = sheetOf(fey(1));
    expect(sheet.spellcasting).toBeUndefined();
    expect(sheet.spellUses).toEqual({});
    expect(sheetOf(fey(1, wise)).spellcasting).toEqual([
      { id: 'gift', ability: 'wisdom', cantrips: ['glow'], prepared: [] },
    ]);
  });

  it('come with the levels of an option, with their uses', () => {
    expect(sheetOf(fey(2, wise)).spellUses).toEqual({});
    const { spellcasting, spellUses, features } = sheetOf(fey(5, wise));
    expect(features).toContain('moonlit');
    expect(spellcasting).toEqual([
      {
        id: 'gift',
        ability: 'wisdom',
        cantrips: ['glow'],
        prepared: ['sleep', 'storm'],
        free: { sleep: 'gift:sleep', storm: 'gift:storm' },
      },
    ]);
    // The proficiency bonus is that of level 5.
    expect(spellUses).toEqual({ 'gift:sleep': 1, 'gift:storm': 3 });
  });

  it('are chosen from a list, at a level, once', () => {
    const feat = 'class/warrior/4/feat';
    const at = (id: string) => `${feat}/adept/${id}`;
    const picks = { ...wise, [feat]: ['adept'] };
    const open = fey(4, picks);
    // It knows the others already, or they are on another list.
    expect(choice(open, at('cantrips'))).toMatchObject({
      kind: 'spell',
      options: ['spark'],
      count: 1,
    });
    expect(choice(open, at('spell')).options).toEqual(['shield']);
    // The levels of the feat gone by, not the others.
    expect(sheetOf(open).features).toContain('deeper');
    expect(sheetOf(open).features).not.toContain('deepest');

    const done = fey(4, {
      ...picks,
      [at('cantrips')]: ['spark'],
      [at('spell')]: ['shield'],
      [at('more')]: ['shield'],
    });
    expect(done.issues).toEqual([
      { path: at('more'), code: 'already-known', value: 'shield' },
    ]);
    const [gift] = sheetOf(done).spellcasting ?? [];
    expect(gift.cantrips).toEqual(['glow', 'spark']);
    expect(gift.prepared).toEqual(['sleep', 'storm', 'shield']);
    expect(gift.free).toHaveProperty('shield');
    expect(fey(4, { ...picks, [at('spell')]: ['storm'] }).issues).toMatchObject(
      [{ code: 'not-offered', value: 'storm' }],
    );
  });

  it('without a use of their own only take slots', () => {
    const feat = 'class/warrior/2/feat';
    const [gift] =
      sheetOf(
        fey(2, {
          ...wise,
          [feat]: ['adept'],
          [`${feat}/adept/more`]: ['shield'],
        }),
      ).spellcasting ?? [];
    expect(gift.prepared).toEqual(['shield']);
    expect(gift.free).toBeUndefined();
  });
});
