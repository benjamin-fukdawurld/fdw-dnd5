import {
  SKILLS,
  createBuild,
  maxHitPoints,
  pick,
  resolveBuild,
  type Build,
  type Catalog,
  type CharacterClass,
  type Choice,
  type Grants,
  type Progression,
} from '@fdw-dnd5/character';
import { combatantOf } from '@fdw-dnd5/combat';
import { countOf, createInventory, purseValue } from '@fdw-dnd5/equipment';
import * as fc from 'fast-check';
import { BACKGROUNDS, BACKGROUND_NAMES } from './backgrounds.js';
import { CATALOG } from './catalog.js';
import { CLASSES, CLASS_NAMES } from './classes.js';
import { FEATS, FEAT_NAMES } from './feats.js';
import { ITEMS, type ItemId } from './items.js';
import { LANGUAGE_NAMES } from './languages.js';
import type { Name } from './lib/types.js';
import { SPECIES, SPECIES_NAMES, TRAIT_NAMES } from './species.js';
import { SPELLS } from './spells.js';
import { TOOLS, TOOL_NAMES, toolsOf } from './tools.js';
import { WEAPONS } from './weapons.js';

const domains: [
  string,
  Record<string, { id: string }>,
  Record<string, Name>,
][] = [
  ['species', SPECIES, SPECIES_NAMES],
  ['backgrounds', BACKGROUNDS, BACKGROUND_NAMES],
  ['classes', CLASSES, CLASS_NAMES],
  ['feats', FEATS, FEAT_NAMES],
  ['tools', TOOLS, TOOL_NAMES],
];

/** A bundle, with those of its levels and of its options. */
function everything(grants: Grants & Partial<Progression>): Grants[] {
  const options = (grants.choices ?? []).flatMap((choice: Choice) =>
    choice.kind === 'option' ? Object.values(choice.options) : [],
  );
  return [
    grants,
    ...[...Object.values(grants.levels ?? {}), ...options].flatMap(everything),
  ];
}

describe('the catalog of characters', () => {
  it('has all of the SRD', () => {
    expect(
      domains.map(([name, all]) => [name, Object.keys(all).length]),
    ).toEqual([
      ['species', 9],
      ['backgrounds', 4],
      ['classes', 12],
      ['feats', 17],
      ['tools', 37],
    ]);
    const categories = Object.values(FEATS).map(({ category }) => category);
    const count = (name: string) =>
      categories.filter((category) => category === name).length;
    expect(
      ['origin', 'general', 'fighting-style', 'epic-boon'].map(count),
    ).toEqual([4, 2, 4, 7]);
    expect(toolsOf('artisan')).toHaveLength(17);
    expect(toolsOf('gaming-set')).toHaveLength(4);
    expect(toolsOf('musical-instrument')).toHaveLength(10);
  });

  it.each(domains)('%s: each has its id and its names', (_, all, names) => {
    for (const [id, item] of Object.entries(all)) expect(item.id).toBe(id);
    expect(Object.keys(names)).toEqual(Object.keys(all));
    for (const language of ['en', 'fr'] as const) {
      const list = Object.values(names).map((name) => name[language]);
      expect(list.every((name) => name.length > 0)).toBe(true);
      expect(new Set(list).size).toBe(list.length);
    }
  });

  it('names every language and every trait', () => {
    expect(Object.keys(LANGUAGE_NAMES)).toEqual(CATALOG.languages);
    const traits = Object.values(SPECIES)
      .flatMap(everything)
      .flatMap(({ features = [] }) => features);
    expect([...new Set(traits)].sort()).toEqual(
      Object.keys(TRAIT_NAMES).sort(),
    );
  });

  it('only refers to what exists', () => {
    const all = [
      CATALOG.common ?? {},
      ...[CATALOG.species, CATALOG.backgrounds, CATALOG.feats].flatMap(
        (entries) => Object.values(entries),
      ),
      ...Object.values(CATALOG.classes).flatMap((entry) => [
        entry,
        entry.multiclass,
      ]),
    ].flatMap(everything);
    const weapons = [...Object.keys(WEAPONS), 'simple', 'martial'];
    for (const grants of all) {
      const { tools = [], feats = [], choices = [] } = grants;
      const from = (kind: string) =>
        choices.flatMap((choice) =>
          choice.kind === kind && 'from' in choice ? (choice.from ?? []) : [],
        );
      const inside = (known: readonly string[], ids: readonly string[]) =>
        expect(ids.filter((id) => !known.includes(id))).toEqual([]);
      inside(CATALOG.tools, [...tools, ...from('tool')]);
      inside(Object.keys(SKILLS), from('skill'));
      inside(CATALOG.languages, from('language'));
      inside(
        Object.keys(FEATS),
        feats.map(({ id }) => id),
      );
      inside(weapons, grants.weapons ?? []);
    }
  });

  it('has the weapons of the monk and of the rogue', () => {
    expect(CLASSES.monk.weapons).toEqual([
      'simple',
      ...['scimitar', 'shortsword', 'hand-crossbow'],
    ]);
    expect(CLASSES.rogue.weapons).toEqual(
      expect.arrayContaining(['rapier', 'whip', 'scimitar', 'hand-crossbow']),
    );
    expect(CLASSES.rogue.weapons).not.toContain('longsword');
  });

  it.each(Object.values<CharacterClass>(CATALOG.classes))(
    '$id: two saves, a feat at its levels',
    ({ id, saves, levels = {} }) => {
      expect(saves).toHaveLength(2);
      const feats = Object.keys(levels).filter((level) =>
        levels[Number(level)].choices?.some((choice) => choice.id === 'feat'),
      );
      const extra: Record<string, string[]> = {
        fighter: ['6', '14'],
        rogue: ['10'],
      };
      expect(feats.sort()).toEqual(
        ['4', '8', '12', '16', '19', ...(extra[id] ?? [])].sort(),
      );
    },
  );
});

const array = {
  strength: 15,
  dexterity: 14,
  constitution: 13,
  intelligence: 8,
  wisdom: 12,
  charisma: 10,
};

describe('a character of the SRD', () => {
  it('a dwarf soldier becomes a fighter', () => {
    let borin = createBuild({
      id: 'borin',
      abilities: { method: 'standard-array', scores: array },
      species: 'dwarf',
      background: 'soldier',
      levels: Array.from({ length: 4 }, () => ({ class: 'fighter' })),
      experience: 2700,
    });
    const answers: [string, ...string[]][] = [
      ['common/languages', 'dwarvish', 'giant'],
      ['background/soldier/abilities', 'strength', 'strength', 'constitution'],
      ['background/soldier/gaming-set', 'dice'],
      ['background/soldier/equipment', 'a'],
      ['class/fighter/1/skills', 'perception', 'survival'],
      ['class/fighter/1/equipment', 'b'],
      ['class/fighter/1/fighting-style', 'defense'],
      ['class/fighter/4/feat', 'grappler'],
      ['class/fighter/4/feat/grappler/ability', 'strength'],
    ];
    for (const [path, ...options] of answers) {
      borin = pick(borin, path, ...options);
    }
    const { sheet, complete } = resolveBuild(borin, CATALOG);
    expect(complete).toBe(true);
    expect(sheet).toMatchObject({
      abilities: { ...array, strength: 18, constitution: 14 },
      feats: ['savage-attacker', 'defense', 'grappler'],
      languages: ['common', 'dwarvish', 'giant'],
      tools: ['dice'],
      resistances: ['poison'],
      senses: { darkvision: 120 },
      items: { arrow: 40, quiver: 2, dice: 1, longbow: 1, shortbow: 1 },
      money: 2500,
    });
    // 10 + 2, then three times 6 + 2, and 1 a level for a dwarf.
    expect(sheet && maxHitPoints(sheet)).toBe(12 + 24 + 4);
  });

  it('starts with the tool that it chose, and with a symbol', () => {
    let build = createBuild({
      id: 'li',
      abilities: { method: 'standard-array', scores: array },
      background: 'acolyte',
      levels: [{ class: 'monk' }],
    });
    build = pick(build, 'class/monk/1/tool', 'flute');
    build = pick(build, 'class/monk/1/equipment', 'a');
    build = pick(build, 'background/acolyte/equipment', 'a');
    build = pick(
      build,
      'background/acolyte/equipment/a/holy-symbol',
      'reliquary',
    );
    const { sheet } = resolveBuild(build, CATALOG);
    expect(sheet?.items).toMatchObject({ flute: 1, reliquary: 1, dagger: 5 });
    expect(sheet?.money).toBe(1900);
  });

  // What each bundle of the class is worth, in gold pieces, the gold being the
  // last one: the items and their price must agree, but for what is chosen.
  it.each([
    ['barbarian', 75, 75],
    // And an instrument.
    ['bard', 73, 90],
    // And a holy symbol, of 5 gold pieces.
    ['cleric', 105, 110],
    ['druid', 50, 50],
    ['fighter', 155, 155, 155],
    // And a tool.
    ['monk', 32, 50],
    ['paladin', 145, 150],
    ['ranger', 150, 150],
    ['rogue', 100, 100],
    ['sorcerer', 55, 50],
    ['warlock', 115, 100],
    // With a spellbook, of 25 gold pieces for us.
    ['wizard', 80, 55],
  ])('%s: starts with what it is worth', (id, ...expected) => {
    const start = createBuild({
      id: 'any',
      abilities: { method: 'standard-array', scores: array },
      levels: [{ class: id }],
    });
    const path = `class/${id}/1/equipment`;
    const { choices } = resolveBuild(start, CATALOG);
    const kit = choices.find((choice) => choice.path === path);
    const values = kit?.options.map((option) => {
      const { sheet } = resolveBuild(pick(start, path, option), CATALOG);
      const worth = Object.entries(sheet?.items ?? {}).map(([item, count]) => {
        const { cost, bundle = 1 } = ITEMS[item as ItemId];
        return (cost * count) / bundle;
      });
      return worth.reduce((sum, cost) => sum + cost, sheet?.money ?? 0) / 100;
    });
    expect(values).toEqual(expected);
  });

  it('a human acolyte learns magic twice, from two lists', () => {
    const path = 'species/human/versatile';
    const build = pick(
      createBuild({ id: 'ada', species: 'human', background: 'acolyte' }),
      path,
      'magic-initiate',
    );
    const { choices } = resolveBuild(build, CATALOG);
    const list = choices.find(
      (choice) => choice.path === `${path}/magic-initiate/spell-list`,
    );
    expect(list?.options).toEqual(['druid', 'wizard']);
    const spells = `${path}/magic-initiate/spell-list/wizard`;
    const wizard = resolveBuild(
      pick(build, `${path}/magic-initiate/spell-list`, 'wizard'),
      CATALOG,
    );
    const options = (id: string) =>
      wizard.choices.find((choice) => choice.path === `${spells}/${id}`)
        ?.options;
    expect(options('cantrips')).toEqual(['fire-bolt']);
    expect(options('spell')).toContain('shield');
  });

  it('a tiefling of level 5 casts the spells of its legacy', () => {
    const build = createBuild({
      id: 'zev',
      abilities: { method: 'standard-array', scores: array },
      species: 'tiefling',
      levels: Array.from({ length: 5 }, () => ({ class: 'fighter' })),
      picks: {
        'species/tiefling/legacy': ['infernal'],
        'species/tiefling/spellcasting-ability': ['charisma'],
      },
    });
    const { sheet } = resolveBuild(build, CATALOG);
    expect(sheet?.spellcasting).toEqual([
      {
        id: 'tiefling',
        ability: 'charisma',
        cantrips: ['thaumaturgy', 'fire-bolt'],
        prepared: ['hellish-rebuke', 'darkness'],
        free: {
          'hellish-rebuke': 'tiefling:hellish-rebuke',
          darkness: 'tiefling:darkness',
        },
      },
    ]);
    expect(sheet && combatantOf(sheet).resources).toMatchObject({
      'tiefling:hellish-rebuke': { current: 1, max: 1 },
    });
  });

  it('knows the spells of the species, but those of lot 10', () => {
    const given = Object.values(SPECIES)
      .flatMap(everything)
      .flatMap(({ spells }) =>
        spells
          ? [...(spells.cantrips ?? []), ...Object.keys(spells.prepared ?? {})]
          : [],
      );
    const missing = given.filter((id) => !Object.hasOwn(SPELLS, id));
    expect([...new Set(missing)].sort()).toEqual([
      'chill-touch',
      'dancing-lights',
      'druidcraft',
      'faerie-fire',
      'longstrider',
      'mending',
      'minor-illusion',
      'misty-step',
      'pass-without-trace',
      'poison-spray',
      'prestidigitation',
      'ray-of-enfeeblement',
      'ray-of-sickness',
      'speak-with-animals',
      'thaumaturgy',
    ]);
  });
});

/** Whole characters, at random: what must hold whatever the player picks. */
describe('a character at random', () => {
  const one = <T>(from: readonly T[], at: number): T => from[at % from.length];

  /** Picks something for each open choice, until there is none left. */
  function finish(start: Build, seeds: readonly number[], catalog: Catalog) {
    let build = start;
    let step = 0;
    for (;;) {
      const result = resolveBuild(build, catalog);
      const open = result.choices.find((choice) => choice.left > 0);
      if (!open) return { build, result };
      expect(step).toBeLessThan(400);
      // An ability may be picked twice, but not past its maximum.
      const nexts = open.options
        .map((option) => pick(build, open.path, ...open.picked, option))
        .filter((next) => resolveBuild(next, catalog).issues.length === 0);
      expect(nexts.length).toBeGreaterThan(0);
      build = one(nexts, one(seeds, step) + step);
      step += 1;
    }
  }
  it('can always be finished, with a sheet that holds', async () => {
    const ids = (entries: object) => fc.constantFrom(...Object.keys(entries));
    await fc.assert(
      fc.property(
        ids(SPECIES),
        ids(BACKGROUNDS),
        fc.array(ids(CLASSES), { minLength: 1, maxLength: 3 }),
        fc.integer({ min: 1, max: 20 }),
        fc.array(fc.nat(1000), { minLength: 5, maxLength: 20 }),
        (species, background, classes, count, seeds) => {
          const start = createBuild({
            id: 'any',
            // Good enough for any class.
            abilities: {
              method: 'rolled',
              rolls: [13, 13, 13, 13, 13, 13],
              scores: {
                strength: 13,
                dexterity: 13,
                constitution: 13,
                intelligence: 13,
                wisdom: 13,
                charisma: 13,
              },
            },
            species,
            background,
            levels: Array.from({ length: count }, (_, index) => ({
              class: one(classes, index),
            })),
          });
          const { build, result } = finish(start, seeds, CATALOG);
          expect(result).toMatchObject({
            complete: true,
            issues: [],
            unused: [],
          });
          const { sheet, choices } = result;
          if (!sheet) throw new Error('No sheet');
          for (const score of Object.values(sheet.abilities)) {
            expect(score).toBeGreaterThanOrEqual(13);
            expect(score).toBeLessThanOrEqual(count < 19 ? 20 : 30);
          }
          const owned = createInventory(sheet, ITEMS);
          expect(purseValue(owned.purse)).toBe(sheet.money);
          for (const [id, amount] of Object.entries(sheet.items)) {
            if (!ITEMS[id as ItemId].contents) {
              expect(countOf(owned, id)).toBeGreaterThanOrEqual(amount);
            }
          }
          expect(sheet.money).toBeGreaterThan(0);
          expect(maxHitPoints(sheet)).toBeGreaterThanOrEqual(count);
          expect(sheet.languages).toHaveLength(3);
          expect(sheet.saves).toHaveLength(2);
          const casting = sheet.spellcasting ?? [];
          expect(
            casting.flatMap(({ free = {} }) => Object.values(free)).sort(),
          ).toEqual(Object.keys(sheet.spellUses).sort());
          expect(new Set(choices.map(({ path }) => path)).size).toBe(
            choices.length,
          );
          // Plain data: a saved build gives the same character.
          const saved: Build = JSON.parse(JSON.stringify(build));
          expect(resolveBuild(saved, CATALOG)).toEqual(result);
          expect(JSON.parse(JSON.stringify(sheet))).toEqual(sheet);
        },
      ),
      { numRuns: 60 },
    );
  });
});
