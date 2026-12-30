import type { Choice, Grants, Species } from '@fdw-dnd5/character';
import type { DamageType } from '@fdw-dnd5/core';
import { spellcastingAbility } from './lib/choices.js';
import type { Name } from './lib/types.js';

/** An option that is a trait of its own, named after it. */
const traits = <Id extends string>(
  options: Record<Id, Grants>,
): Record<Id, Grants> =>
  Object.fromEntries(
    Object.entries<Grants>(options).map(([id, grants]) => [
      id,
      { features: [id], ...grants },
    ]),
  ) as Record<Id, Grants>;

const dragon = (type: DamageType): Grants => ({ resistances: [type] });

/** A cantrip, then a spell at level 3 and another one at level 5. */
const lineage = (
  id: string,
  cantrip: string,
  third: string,
  fifth: string,
  grants: Grants = {},
): Grants => ({
  ...grants,
  spells: { id, cantrips: [cantrip] },
  levels: {
    3: { spells: { id, prepared: { [third]: 1 } } },
    5: { spells: { id, prepared: { [fifth]: 1 } } },
  },
});

const mediumOrSmall: Choice = {
  id: 'size',
  kind: 'option',
  options: { medium: { size: 'medium' }, small: { size: 'small' } },
};

/**
 * The species of the SRD: what they change on the sheet, and the names of
 * their other traits. Their spells are named, though some are not in `SPELLS`
 * yet. The cantrip that a high elf changes after a long rest is up to the game.
 */
export const SPECIES = {
  dragonborn: {
    id: 'dragonborn',
    size: 'medium',
    speed: 30,
    senses: { darkvision: 60 },
    features: ['breath-weapon'],
    choices: [
      {
        id: 'ancestry',
        kind: 'option',
        options: traits({
          'black-dragon': dragon('acid'),
          'blue-dragon': dragon('lightning'),
          'brass-dragon': dragon('fire'),
          'bronze-dragon': dragon('lightning'),
          'copper-dragon': dragon('acid'),
          'gold-dragon': dragon('fire'),
          'green-dragon': dragon('poison'),
          'red-dragon': dragon('fire'),
          'silver-dragon': dragon('cold'),
          'white-dragon': dragon('cold'),
        }),
      },
    ],
    levels: { 5: { features: ['draconic-flight'] } },
  },
  dwarf: {
    id: 'dwarf',
    size: 'medium',
    speed: 30,
    senses: { darkvision: 120 },
    resistances: ['poison'],
    hitPointsPerLevel: 1,
    features: ['dwarven-resilience', 'stonecunning'],
  },
  elf: {
    id: 'elf',
    size: 'medium',
    speed: 30,
    senses: { darkvision: 60 },
    features: ['fey-ancestry', 'trance'],
    choices: [
      {
        id: 'lineage',
        kind: 'option',
        options: traits({
          drow: lineage('elf', 'dancing-lights', 'faerie-fire', 'darkness', {
            senses: { darkvision: 120 },
          }),
          'high-elf': lineage(
            'elf',
            'prestidigitation',
            'detect-magic',
            'misty-step',
          ),
          'wood-elf': lineage(
            'elf',
            'druidcraft',
            'longstrider',
            'pass-without-trace',
            { speed: 35 },
          ),
        }),
      },
      spellcastingAbility('elf'),
      {
        id: 'keen-senses',
        kind: 'skill',
        from: ['insight', 'perception', 'survival'],
      },
    ],
  },
  gnome: {
    id: 'gnome',
    size: 'small',
    speed: 30,
    senses: { darkvision: 60 },
    features: ['gnomish-cunning'],
    choices: [
      {
        id: 'lineage',
        kind: 'option',
        options: traits({
          'forest-gnome': {
            spells: {
              id: 'gnome',
              cantrips: ['minor-illusion'],
              prepared: { 'speak-with-animals': 'proficiency-bonus' },
            },
          },
          'rock-gnome': {
            spells: { id: 'gnome', cantrips: ['mending', 'prestidigitation'] },
          },
        }),
      },
      spellcastingAbility('gnome'),
    ],
  },
  goliath: {
    id: 'goliath',
    size: 'medium',
    speed: 35,
    features: ['powerful-build'],
    carrySizes: 1,
    choices: [
      {
        id: 'ancestry',
        kind: 'option',
        options: traits({
          'clouds-jaunt': {},
          'fires-burn': {},
          'frosts-chill': {},
          'hills-tumble': {},
          'stones-endurance': {},
          'storms-thunder': {},
        }),
      },
    ],
    levels: { 5: { features: ['large-form'] } },
  },
  halfling: {
    id: 'halfling',
    size: 'small',
    speed: 30,
    features: ['brave', 'halfling-nimbleness', 'luck', 'naturally-stealthy'],
  },
  human: {
    id: 'human',
    speed: 30,
    features: ['resourceful'],
    choices: [
      mediumOrSmall,
      { id: 'skillful', kind: 'skill' },
      { id: 'versatile', kind: 'feat', categories: ['origin'] },
    ],
  },
  orc: {
    id: 'orc',
    size: 'medium',
    speed: 30,
    senses: { darkvision: 120 },
    features: ['adrenaline-rush', 'relentless-endurance'],
  },
  tiefling: {
    id: 'tiefling',
    speed: 30,
    senses: { darkvision: 60 },
    features: ['otherworldly-presence'],
    spells: { id: 'tiefling', cantrips: ['thaumaturgy'] },
    choices: [
      mediumOrSmall,
      {
        id: 'legacy',
        kind: 'option',
        options: traits({
          abyssal: lineage(
            'tiefling',
            'poison-spray',
            'ray-of-sickness',
            'hold-person',
            { resistances: ['poison'] },
          ),
          chthonic: lineage(
            'tiefling',
            'chill-touch',
            'false-life',
            'ray-of-enfeeblement',
            { resistances: ['necrotic'] },
          ),
          infernal: lineage(
            'tiefling',
            'fire-bolt',
            'hellish-rebuke',
            'darkness',
            { resistances: ['fire'] },
          ),
        }),
      },
      spellcastingAbility('tiefling'),
    ],
  },
} satisfies Record<string, Species>;

export type SpeciesId = keyof typeof SPECIES;

export const SPECIES_NAMES: Readonly<Record<SpeciesId, Name>> = {
  dragonborn: { en: 'Dragonborn', fr: 'Drakéide' },
  dwarf: { en: 'Dwarf', fr: 'Nain' },
  elf: { en: 'Elf', fr: 'Elfe' },
  gnome: { en: 'Gnome', fr: 'Gnome' },
  goliath: { en: 'Goliath', fr: 'Goliath' },
  halfling: { en: 'Halfling', fr: 'Halfelin' },
  human: { en: 'Human', fr: 'Humain' },
  orc: { en: 'Orc', fr: 'Orc' },
  tiefling: { en: 'Tiefling', fr: 'Tieffelin' },
};

/** The names of the traits, by the name that the sheet has in `features`. */
export const TRAIT_NAMES: Readonly<Record<string, Name>> = {
  'breath-weapon': { en: 'Breath Weapon', fr: 'Souffle' },
  'black-dragon': { en: 'Black Dragon', fr: 'Dragon noir' },
  'blue-dragon': { en: 'Blue Dragon', fr: 'Dragon bleu' },
  'brass-dragon': { en: 'Brass Dragon', fr: "Dragon d'airain" },
  'bronze-dragon': { en: 'Bronze Dragon', fr: 'Dragon de bronze' },
  'copper-dragon': { en: 'Copper Dragon', fr: 'Dragon de cuivre' },
  'gold-dragon': { en: 'Gold Dragon', fr: "Dragon d'or" },
  'green-dragon': { en: 'Green Dragon', fr: 'Dragon vert' },
  'red-dragon': { en: 'Red Dragon', fr: 'Dragon rouge' },
  'silver-dragon': { en: 'Silver Dragon', fr: "Dragon d'argent" },
  'white-dragon': { en: 'White Dragon', fr: 'Dragon blanc' },
  'draconic-flight': { en: 'Draconic Flight', fr: 'Vol draconique' },
  'dwarven-resilience': { en: 'Dwarven Resilience', fr: 'Résistance naine' },
  stonecunning: { en: 'Stonecunning', fr: 'Connaissance de la pierre' },
  'fey-ancestry': { en: 'Fey Ancestry', fr: 'Ascendance féerique' },
  trance: { en: 'Trance', fr: 'Transe' },
  drow: { en: 'Drow', fr: 'Drow' },
  'high-elf': { en: 'High Elf', fr: 'Haut-elfe' },
  'wood-elf': { en: 'Wood Elf', fr: 'Elfe sylvestre' },
  'gnomish-cunning': { en: 'Gnomish Cunning', fr: 'Ruse gnome' },
  'forest-gnome': { en: 'Forest Gnome', fr: 'Gnome des forêts' },
  'rock-gnome': { en: 'Rock Gnome', fr: 'Gnome des roches' },
  'powerful-build': { en: 'Powerful Build', fr: 'Forte carrure' },
  'clouds-jaunt': { en: "Cloud's Jaunt", fr: 'Escapade des nuages' },
  'fires-burn': { en: "Fire's Burn", fr: 'Brûlure du feu' },
  'frosts-chill': { en: "Frost's Chill", fr: 'Froideur du givre' },
  'hills-tumble': { en: "Hill's Tumble", fr: 'Renversement des collines' },
  'stones-endurance': { en: "Stone's Endurance", fr: 'Endurance de la pierre' },
  'storms-thunder': { en: "Storm's Thunder", fr: 'Tonnerre des tempêtes' },
  'large-form': { en: 'Large Form', fr: 'Grande taille' },
  brave: { en: 'Brave', fr: 'Brave' },
  'halfling-nimbleness': {
    en: 'Halfling Nimbleness',
    fr: 'Agilité halfeline',
  },
  luck: { en: 'Luck', fr: 'Chance' },
  'naturally-stealthy': {
    en: 'Naturally Stealthy',
    fr: 'Discrétion naturelle',
  },
  resourceful: { en: 'Resourceful', fr: 'Ingénieux' },
  'adrenaline-rush': { en: 'Adrenaline Rush', fr: "Montée d'adrénaline" },
  'relentless-endurance': {
    en: 'Relentless Endurance',
    fr: 'Endurance implacable',
  },
  'otherworldly-presence': {
    en: 'Otherworldly Presence',
    fr: "Présence d'outre-monde",
  },
  abyssal: { en: 'Abyssal', fr: 'Abyssal' },
  chthonic: { en: 'Chthonic', fr: 'Chthonien' },
  infernal: { en: 'Infernal', fr: 'Infernal' },
};
