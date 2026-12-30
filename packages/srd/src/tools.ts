import type { Ability } from '@fdw-dnd5/core';
import type { Name } from './lib/types.js';

export type ToolCategory =
  'artisan' | 'gaming-set' | 'musical-instrument' | 'other';

export interface Tool {
  id: string;
  category: ToolCategory;
  /** The one its checks usually go with. */
  ability: Ability;
}

/** The tools of the SRD, by category. */
export const TOOLS = {
  'alchemists-supplies': {
    id: 'alchemists-supplies',
    category: 'artisan',
    ability: 'intelligence',
  },
  'brewers-supplies': {
    id: 'brewers-supplies',
    category: 'artisan',
    ability: 'intelligence',
  },
  'calligraphers-supplies': {
    id: 'calligraphers-supplies',
    category: 'artisan',
    ability: 'dexterity',
  },
  'carpenters-tools': {
    id: 'carpenters-tools',
    category: 'artisan',
    ability: 'strength',
  },
  'cartographers-tools': {
    id: 'cartographers-tools',
    category: 'artisan',
    ability: 'wisdom',
  },
  'cobblers-tools': {
    id: 'cobblers-tools',
    category: 'artisan',
    ability: 'dexterity',
  },
  'cooks-utensils': {
    id: 'cooks-utensils',
    category: 'artisan',
    ability: 'wisdom',
  },
  'glassblowers-tools': {
    id: 'glassblowers-tools',
    category: 'artisan',
    ability: 'intelligence',
  },
  'jewelers-tools': {
    id: 'jewelers-tools',
    category: 'artisan',
    ability: 'intelligence',
  },
  'leatherworkers-tools': {
    id: 'leatherworkers-tools',
    category: 'artisan',
    ability: 'dexterity',
  },
  'masons-tools': {
    id: 'masons-tools',
    category: 'artisan',
    ability: 'strength',
  },
  'painters-supplies': {
    id: 'painters-supplies',
    category: 'artisan',
    ability: 'wisdom',
  },
  'potters-tools': {
    id: 'potters-tools',
    category: 'artisan',
    ability: 'intelligence',
  },
  'smiths-tools': {
    id: 'smiths-tools',
    category: 'artisan',
    ability: 'strength',
  },
  'tinkers-tools': {
    id: 'tinkers-tools',
    category: 'artisan',
    ability: 'dexterity',
  },
  'weavers-tools': {
    id: 'weavers-tools',
    category: 'artisan',
    ability: 'dexterity',
  },
  'woodcarvers-tools': {
    id: 'woodcarvers-tools',
    category: 'artisan',
    ability: 'dexterity',
  },
  dice: { id: 'dice', category: 'gaming-set', ability: 'wisdom' },
  dragonchess: {
    id: 'dragonchess',
    category: 'gaming-set',
    ability: 'intelligence',
  },
  'playing-cards': {
    id: 'playing-cards',
    category: 'gaming-set',
    ability: 'charisma',
  },
  'three-dragon-ante': {
    id: 'three-dragon-ante',
    category: 'gaming-set',
    ability: 'charisma',
  },
  bagpipes: {
    id: 'bagpipes',
    category: 'musical-instrument',
    ability: 'charisma',
  },
  drum: { id: 'drum', category: 'musical-instrument', ability: 'charisma' },
  dulcimer: {
    id: 'dulcimer',
    category: 'musical-instrument',
    ability: 'charisma',
  },
  flute: { id: 'flute', category: 'musical-instrument', ability: 'charisma' },
  horn: { id: 'horn', category: 'musical-instrument', ability: 'charisma' },
  lute: { id: 'lute', category: 'musical-instrument', ability: 'charisma' },
  lyre: { id: 'lyre', category: 'musical-instrument', ability: 'charisma' },
  'pan-flute': {
    id: 'pan-flute',
    category: 'musical-instrument',
    ability: 'charisma',
  },
  shawm: { id: 'shawm', category: 'musical-instrument', ability: 'charisma' },
  viol: { id: 'viol', category: 'musical-instrument', ability: 'charisma' },
  'disguise-kit': {
    id: 'disguise-kit',
    category: 'other',
    ability: 'charisma',
  },
  'forgery-kit': { id: 'forgery-kit', category: 'other', ability: 'dexterity' },
  'herbalism-kit': {
    id: 'herbalism-kit',
    category: 'other',
    ability: 'intelligence',
  },
  'navigators-tools': {
    id: 'navigators-tools',
    category: 'other',
    ability: 'wisdom',
  },
  'poisoners-kit': {
    id: 'poisoners-kit',
    category: 'other',
    ability: 'intelligence',
  },
  'thieves-tools': {
    id: 'thieves-tools',
    category: 'other',
    ability: 'dexterity',
  },
} satisfies Record<string, Tool>;

export type ToolId = keyof typeof TOOLS;

/** The ids of the tools of one category. */
export function toolsOf(category: ToolCategory): ToolId[] {
  return (Object.keys(TOOLS) as ToolId[]).filter(
    (id) => TOOLS[id].category === category,
  );
}

export const TOOL_NAMES: Readonly<Record<ToolId, Name>> = {
  'alchemists-supplies': {
    en: "Alchemist's Supplies",
    fr: "Matériel d'alchimiste",
  },
  'brewers-supplies': { en: "Brewer's Supplies", fr: 'Matériel de brasseur' },
  'calligraphers-supplies': {
    en: "Calligrapher's Supplies",
    fr: 'Matériel de calligraphe',
  },
  'carpenters-tools': { en: "Carpenter's Tools", fr: 'Outils de charpentier' },
  'cartographers-tools': {
    en: "Cartographer's Tools",
    fr: 'Outils de cartographe',
  },
  'cobblers-tools': { en: "Cobbler's Tools", fr: 'Outils de cordonnier' },
  'cooks-utensils': { en: "Cook's Utensils", fr: 'Ustensiles de cuisinier' },
  'glassblowers-tools': {
    en: "Glassblower's Tools",
    fr: 'Outils de souffleur de verre',
  },
  'jewelers-tools': { en: "Jeweler's Tools", fr: 'Outils de joaillier' },
  'leatherworkers-tools': {
    en: "Leatherworker's Tools",
    fr: 'Outils de tanneur',
  },
  'masons-tools': { en: "Mason's Tools", fr: 'Outils de maçon' },
  'painters-supplies': { en: "Painter's Supplies", fr: 'Matériel de peintre' },
  'potters-tools': { en: "Potter's Tools", fr: 'Outils de potier' },
  'smiths-tools': { en: "Smith's Tools", fr: 'Outils de forgeron' },
  'tinkers-tools': { en: "Tinker's Tools", fr: 'Outils de bricoleur' },
  'weavers-tools': { en: "Weaver's Tools", fr: 'Outils de tisserand' },
  'woodcarvers-tools': {
    en: "Woodcarver's Tools",
    fr: 'Outils de sculpteur sur bois',
  },
  dice: { en: 'Dice', fr: 'Dés' },
  dragonchess: { en: 'Dragonchess', fr: 'Échecs draconiques' },
  'playing-cards': { en: 'Playing Cards', fr: 'Cartes à jouer' },
  'three-dragon-ante': {
    en: 'Three-Dragon Ante',
    fr: 'Mise des trois dragons',
  },
  bagpipes: { en: 'Bagpipes', fr: 'Cornemuse' },
  drum: { en: 'Drum', fr: 'Tambour' },
  dulcimer: { en: 'Dulcimer', fr: 'Tympanon' },
  flute: { en: 'Flute', fr: 'Flûte' },
  horn: { en: 'Horn', fr: 'Cor' },
  lute: { en: 'Lute', fr: 'Luth' },
  lyre: { en: 'Lyre', fr: 'Lyre' },
  'pan-flute': { en: 'Pan Flute', fr: 'Flûte de Pan' },
  shawm: { en: 'Shawm', fr: 'Chalemie' },
  viol: { en: 'Viol', fr: 'Viole' },
  'disguise-kit': { en: 'Disguise Kit', fr: 'Nécessaire de déguisement' },
  'forgery-kit': { en: 'Forgery Kit', fr: 'Nécessaire de contrefaçon' },
  'herbalism-kit': { en: 'Herbalism Kit', fr: "Nécessaire d'herboriste" },
  'navigators-tools': {
    en: "Navigator's Tools",
    fr: 'Instruments de navigateur',
  },
  'poisoners-kit': { en: "Poisoner's Kit", fr: "Nécessaire d'empoisonneur" },
  'thieves-tools': { en: "Thieves' Tools", fr: 'Outils de voleur' },
};
