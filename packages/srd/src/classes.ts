import type {
  CharacterClass,
  Choice,
  Grants,
  Skill,
  Training,
} from '@fdw-dnd5/character';
import type { Weapon, WeaponProperty } from '@fdw-dnd5/equipment';
import type { Name } from './lib/types.js';
import { toolsOf } from './tools.js';
import { WEAPONS } from './weapons.js';

const LIGHT: Training['armor'] = ['light'];
const MEDIUM: Training['armor'] = ['light', 'medium', 'shield'];
const HEAVY: Training['armor'] = ['light', 'medium', 'heavy', 'shield'];

/** The martial weapons that have one of these properties. */
const martialWith = (...properties: WeaponProperty[]) =>
  Object.values<Weapon>(WEAPONS)
    .filter(
      (weapon) =>
        weapon.category === 'martial' &&
        properties.some((property) => weapon.properties.includes(property)),
    )
    .map(({ id }) => id);

const skills = (count: number, ...from: Skill[]): Choice => ({
  id: 'skills',
  kind: 'skill',
  count,
  // No list: any skill.
  ...(from.length > 0 && { from }),
});

const instruments = (count: number): Choice => ({
  id: 'instruments',
  kind: 'tool',
  count,
  from: toolsOf('musical-instrument'),
});

const feat: Choice = { id: 'feat', kind: 'feat' };
const STYLE: Grants = {
  features: ['fighting-style'],
  choices: [
    { id: 'fighting-style', kind: 'feat', categories: ['fighting-style'] },
  ],
};

/** The levels of a class, with a feat at some of them, and at level 19. */
const levels = (
  at: readonly number[],
  others: Record<number, Grants> = {},
): Record<number, Grants> => ({
  ...others,
  ...Object.fromEntries(
    [...at, 19].map((level) => [level, { choices: [feat] }]),
  ),
});

const MOST = [4, 8, 12, 16];
const casts = { 1: { features: ['spellcasting'] } };

const RANGER_SKILLS: Skill[] = [
  'animal-handling',
  'athletics',
  'insight',
  'investigation',
  'nature',
  'perception',
  'stealth',
  'survival',
];
const ROGUE_SKILLS: Skill[] = [
  'acrobatics',
  'athletics',
  'deception',
  'insight',
  'intimidation',
  'investigation',
  'perception',
  'persuasion',
  'sleight-of-hand',
  'stealth',
];

/**
 * The classes of the SRD: their proficiencies and the levels that give a feat.
 * Their other features are not there yet.
 */
export const CLASSES = {
  barbarian: {
    id: 'barbarian',
    hitDie: 12,
    primary: [['strength']],
    saves: ['strength', 'constitution'],
    armor: MEDIUM,
    weapons: ['simple', 'martial'],
    choices: [
      skills(
        2,
        'animal-handling',
        'athletics',
        'intimidation',
        'nature',
        'perception',
        'survival',
      ),
    ],
    multiclass: { armor: ['shield'], weapons: ['martial'] },
    levels: levels(MOST),
  },
  bard: {
    id: 'bard',
    hitDie: 8,
    primary: [['charisma']],
    saves: ['dexterity', 'charisma'],
    armor: LIGHT,
    weapons: ['simple'],
    choices: [skills(3), instruments(3)],
    multiclass: { armor: LIGHT, choices: [skills(1), instruments(1)] },
    levels: levels(MOST, casts),
  },
  cleric: {
    id: 'cleric',
    hitDie: 8,
    primary: [['wisdom']],
    saves: ['wisdom', 'charisma'],
    armor: MEDIUM,
    weapons: ['simple'],
    choices: [
      skills(2, 'history', 'insight', 'medicine', 'persuasion', 'religion'),
    ],
    multiclass: { armor: MEDIUM },
    levels: levels(MOST, casts),
  },
  druid: {
    id: 'druid',
    hitDie: 8,
    primary: [['wisdom']],
    saves: ['intelligence', 'wisdom'],
    armor: ['light', 'shield'],
    weapons: ['simple'],
    tools: ['herbalism-kit'],
    choices: [
      skills(
        2,
        'animal-handling',
        'arcana',
        'insight',
        'medicine',
        'nature',
        'perception',
        'religion',
        'survival',
      ),
    ],
    multiclass: { armor: ['light', 'shield'] },
    levels: levels(MOST, casts),
  },
  fighter: {
    id: 'fighter',
    hitDie: 10,
    primary: [['strength', 'dexterity']],
    saves: ['strength', 'constitution'],
    armor: HEAVY,
    weapons: ['simple', 'martial'],
    choices: [
      skills(
        2,
        'acrobatics',
        'animal-handling',
        'athletics',
        'history',
        'insight',
        'intimidation',
        'perception',
        'persuasion',
        'survival',
      ),
    ],
    multiclass: { armor: MEDIUM, weapons: ['martial'] },
    levels: levels([4, 6, 8, 12, 14, 16], { 1: STYLE }),
  },
  monk: {
    id: 'monk',
    hitDie: 8,
    primary: [['dexterity'], ['wisdom']],
    saves: ['strength', 'dexterity'],
    weapons: ['simple', ...martialWith('light')],
    choices: [
      skills(
        2,
        'acrobatics',
        'athletics',
        'history',
        'insight',
        'religion',
        'stealth',
      ),
      {
        id: 'tool',
        kind: 'tool',
        from: [...toolsOf('artisan'), ...toolsOf('musical-instrument')],
      },
    ],
    multiclass: {},
    levels: levels(MOST),
  },
  paladin: {
    id: 'paladin',
    hitDie: 10,
    primary: [['strength'], ['charisma']],
    saves: ['wisdom', 'charisma'],
    armor: HEAVY,
    weapons: ['simple', 'martial'],
    choices: [
      skills(
        2,
        'athletics',
        'insight',
        'intimidation',
        'medicine',
        'persuasion',
        'religion',
      ),
    ],
    multiclass: { armor: MEDIUM, weapons: ['martial'] },
    levels: levels(MOST, { ...casts, 2: STYLE }),
  },
  ranger: {
    id: 'ranger',
    hitDie: 10,
    primary: [['dexterity'], ['wisdom']],
    saves: ['strength', 'dexterity'],
    armor: MEDIUM,
    weapons: ['simple', 'martial'],
    choices: [skills(3, ...RANGER_SKILLS)],
    multiclass: {
      armor: MEDIUM,
      weapons: ['martial'],
      choices: [skills(1, ...RANGER_SKILLS)],
    },
    levels: levels(MOST, { ...casts, 2: STYLE }),
  },
  rogue: {
    id: 'rogue',
    hitDie: 8,
    primary: [['dexterity']],
    saves: ['dexterity', 'intelligence'],
    armor: LIGHT,
    weapons: ['simple', ...martialWith('finesse', 'light')],
    tools: ['thieves-tools'],
    choices: [skills(4, ...ROGUE_SKILLS)],
    multiclass: {
      armor: LIGHT,
      tools: ['thieves-tools'],
      choices: [skills(1, ...ROGUE_SKILLS)],
    },
    levels: levels([4, 8, 10, 12, 16]),
  },
  sorcerer: {
    id: 'sorcerer',
    hitDie: 6,
    primary: [['charisma']],
    saves: ['constitution', 'charisma'],
    weapons: ['simple'],
    choices: [
      skills(
        2,
        'arcana',
        'deception',
        'insight',
        'intimidation',
        'persuasion',
        'religion',
      ),
    ],
    multiclass: {},
    levels: levels(MOST, casts),
  },
  warlock: {
    id: 'warlock',
    hitDie: 8,
    primary: [['charisma']],
    saves: ['wisdom', 'charisma'],
    armor: LIGHT,
    weapons: ['simple'],
    choices: [
      skills(
        2,
        'arcana',
        'deception',
        'history',
        'intimidation',
        'investigation',
        'nature',
        'religion',
      ),
    ],
    multiclass: { armor: LIGHT },
    levels: levels(MOST, { 1: { features: ['pact-magic'] } }),
  },
  wizard: {
    id: 'wizard',
    hitDie: 6,
    primary: [['intelligence']],
    saves: ['intelligence', 'wisdom'],
    weapons: ['simple'],
    choices: [
      skills(
        2,
        'arcana',
        'history',
        'insight',
        'investigation',
        'medicine',
        'nature',
        'religion',
      ),
    ],
    multiclass: {},
    levels: levels(MOST, casts),
  },
} satisfies Record<string, CharacterClass>;

export type ClassId = keyof typeof CLASSES;

export const CLASS_NAMES: Readonly<Record<ClassId, Name>> = {
  barbarian: { en: 'Barbarian', fr: 'Barbare' },
  bard: { en: 'Bard', fr: 'Barde' },
  cleric: { en: 'Cleric', fr: 'Clerc' },
  druid: { en: 'Druid', fr: 'Druide' },
  fighter: { en: 'Fighter', fr: 'Guerrier' },
  monk: { en: 'Monk', fr: 'Moine' },
  paladin: { en: 'Paladin', fr: 'Paladin' },
  ranger: { en: 'Ranger', fr: 'Rôdeur' },
  rogue: { en: 'Rogue', fr: 'Roublard' },
  sorcerer: { en: 'Sorcerer', fr: 'Ensorceleur' },
  warlock: { en: 'Warlock', fr: 'Occultiste' },
  wizard: { en: 'Wizard', fr: 'Magicien' },
};
