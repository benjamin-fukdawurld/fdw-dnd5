import type { Feat, Grants } from '@fdw-dnd5/character';
import { spellcastingAbility } from './lib/choices.js';
import type { Name } from './lib/types.js';

const raised = { id: 'ability', kind: 'ability', max: 30 } as const;

const boon = <Id extends string>(id: Id) => ({
  id,
  category: 'epic-boon' as const,
  requires: { level: 19 },
  choices: [raised],
});

const style = <Id extends string>(id: Id) => ({
  id,
  category: 'fighting-style' as const,
  requires: { feature: 'fighting-style' },
});

/** Two cantrips and a spell of level 1, from the list of a class. */
const initiate = (list: string) => {
  const to = `magic-initiate-${list}`;
  return {
    choices: [
      spellcastingAbility(to),
      { id: 'cantrips', kind: 'spell', to, list, level: 0, count: 2 },
      { id: 'spell', kind: 'spell', to, list, level: 1, uses: 1 },
    ],
  } as const satisfies Grants;
};

/**
 * The feats of the SRD, by category: who can take them, and what they change
 * on the sheet.
 */
export const FEATS = {
  alert: { id: 'alert', category: 'origin' },
  'magic-initiate': {
    id: 'magic-initiate',
    category: 'origin',
    repeatable: { distinct: 'spell-list' },
    choices: [
      {
        id: 'spell-list',
        kind: 'option',
        options: {
          cleric: initiate('cleric'),
          druid: initiate('druid'),
          wizard: initiate('wizard'),
        },
      },
    ],
  },
  'savage-attacker': { id: 'savage-attacker', category: 'origin' },
  skilled: {
    id: 'skilled',
    category: 'origin',
    repeatable: true,
    choices: [{ id: 'proficiencies', kind: 'proficiency', count: 3 }],
  },
  'ability-score-improvement': {
    id: 'ability-score-improvement',
    category: 'general',
    requires: { level: 4 },
    repeatable: true,
    choices: [{ id: 'abilities', kind: 'ability', count: 2, each: 2 }],
  },
  grappler: {
    id: 'grappler',
    category: 'general',
    requires: { level: 4, abilities: ['strength', 'dexterity'] },
    choices: [
      { id: 'ability', kind: 'ability', from: ['strength', 'dexterity'] },
    ],
  },
  archery: style('archery'),
  defense: style('defense'),
  'great-weapon-fighting': style('great-weapon-fighting'),
  'two-weapon-fighting': style('two-weapon-fighting'),
  'boon-of-combat-prowess': boon('boon-of-combat-prowess'),
  'boon-of-dimensional-travel': boon('boon-of-dimensional-travel'),
  'boon-of-fate': boon('boon-of-fate'),
  'boon-of-irresistible-offense': boon('boon-of-irresistible-offense'),
  'boon-of-spell-recall': {
    ...boon('boon-of-spell-recall'),
    requires: { level: 19, feature: 'spellcasting' },
  },
  'boon-of-the-night-spirit': boon('boon-of-the-night-spirit'),
  'boon-of-truesight': {
    ...boon('boon-of-truesight'),
    senses: { truesight: 60 },
  },
} satisfies Record<string, Feat>;

export type FeatId = keyof typeof FEATS;

export const FEAT_NAMES: Readonly<Record<FeatId, Name>> = {
  alert: { en: 'Alert', fr: 'Vigilant' },
  'magic-initiate': { en: 'Magic Initiate', fr: 'Initié à la magie' },
  'savage-attacker': { en: 'Savage Attacker', fr: 'Agresseur sauvage' },
  skilled: { en: 'Skilled', fr: 'Doué' },
  'ability-score-improvement': {
    en: 'Ability Score Improvement',
    fr: 'Amélioration de caractéristiques',
  },
  grappler: { en: 'Grappler', fr: 'Lutteur' },
  archery: { en: 'Archery', fr: 'Archerie' },
  defense: { en: 'Defense', fr: 'Défense' },
  'great-weapon-fighting': {
    en: 'Great Weapon Fighting',
    fr: 'Combat aux armes lourdes',
  },
  'two-weapon-fighting': {
    en: 'Two-Weapon Fighting',
    fr: 'Combat à deux armes',
  },
  'boon-of-combat-prowess': {
    en: 'Boon of Combat Prowess',
    fr: 'Faveur de prouesse au combat',
  },
  'boon-of-dimensional-travel': {
    en: 'Boon of Dimensional Travel',
    fr: 'Faveur de voyage dimensionnel',
  },
  'boon-of-fate': { en: 'Boon of Fate', fr: 'Faveur du destin' },
  'boon-of-irresistible-offense': {
    en: 'Boon of Irresistible Offense',
    fr: "Faveur d'assaut irrésistible",
  },
  'boon-of-spell-recall': {
    en: 'Boon of Spell Recall',
    fr: 'Faveur de rappel de sort',
  },
  'boon-of-the-night-spirit': {
    en: 'Boon of the Night Spirit',
    fr: "Faveur de l'esprit nocturne",
  },
  'boon-of-truesight': {
    en: 'Boon of Truesight',
    fr: 'Faveur de vision véritable',
  },
};
