import type { Name } from './lib/types.js';

/** The languages that a new character chooses from, besides Common. */
export const STANDARD_LANGUAGES = [
  'common-sign-language',
  'draconic',
  'dwarvish',
  'elvish',
  'giant',
  'gnomish',
  'goblin',
  'halfling',
  'orc',
] as const;

/** Those that only a feature, or the game master, gives. */
export const RARE_LANGUAGES = [
  'abyssal',
  'celestial',
  'deep-speech',
  'druidic',
  'infernal',
  'primordial',
  'sylvan',
  'thieves-cant',
  'undercommon',
] as const;

export type LanguageId =
  | 'common'
  | (typeof STANDARD_LANGUAGES)[number]
  | (typeof RARE_LANGUAGES)[number];

export const LANGUAGE_NAMES: Readonly<Record<LanguageId, Name>> = {
  common: { en: 'Common', fr: 'Commun' },
  'common-sign-language': {
    en: 'Common Sign Language',
    fr: 'Langue des signes commune',
  },
  draconic: { en: 'Draconic', fr: 'Draconique' },
  dwarvish: { en: 'Dwarvish', fr: 'Nain' },
  elvish: { en: 'Elvish', fr: 'Elfique' },
  giant: { en: 'Giant', fr: 'Géant' },
  gnomish: { en: 'Gnomish', fr: 'Gnome' },
  goblin: { en: 'Goblin', fr: 'Gobelin' },
  halfling: { en: 'Halfling', fr: 'Halfelin' },
  orc: { en: 'Orc', fr: 'Orc' },
  abyssal: { en: 'Abyssal', fr: 'Abyssal' },
  celestial: { en: 'Celestial', fr: 'Céleste' },
  'deep-speech': { en: 'Deep Speech', fr: 'Profond' },
  druidic: { en: 'Druidic', fr: 'Druidique' },
  infernal: { en: 'Infernal', fr: 'Infernal' },
  primordial: { en: 'Primordial', fr: 'Primordial' },
  sylvan: { en: 'Sylvan', fr: 'Sylvestre' },
  'thieves-cant': { en: "Thieves' Cant", fr: 'Argot des voleurs' },
  undercommon: { en: 'Undercommon', fr: 'Commun des profondeurs' },
};
