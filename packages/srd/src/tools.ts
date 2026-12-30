import type { Ability } from '@fdw-dnd5/core';
import type { Name } from './lib/types.js';

export type ToolCategory =
  'artisan' | 'gaming-set' | 'musical-instrument' | 'other';

export interface Tool {
  id: string;
  category: ToolCategory;
  /** The one its checks usually go with. */
  ability: Ability;
  /** What it does with the Utilize action, and the difficulty of each. */
  uses: Readonly<Record<string, number>>;
}

const GAMES = { 'discern-cheating': 10, 'win-game': 20 };
const MUSIC = { 'play-known-tune': 10, 'improvise-song': 15 };

/** The tools of the SRD, by category. */
export const TOOLS = {
  'alchemists-supplies': {
    id: 'alchemists-supplies',
    category: 'artisan',
    ability: 'intelligence',
    uses: { 'identify-substance': 15, 'start-fire': 15 },
  },
  'brewers-supplies': {
    id: 'brewers-supplies',
    category: 'artisan',
    ability: 'intelligence',
    uses: { 'detect-poisoned-drink': 15, 'identify-alcohol': 10 },
  },
  'calligraphers-supplies': {
    id: 'calligraphers-supplies',
    category: 'artisan',
    ability: 'dexterity',
    uses: { 'guard-against-forgery': 15 },
  },
  'carpenters-tools': {
    id: 'carpenters-tools',
    category: 'artisan',
    ability: 'strength',
    uses: { 'seal-or-pry-open': 20 },
  },
  'cartographers-tools': {
    id: 'cartographers-tools',
    category: 'artisan',
    ability: 'wisdom',
    uses: { 'draft-map': 15 },
  },
  'cobblers-tools': {
    id: 'cobblers-tools',
    category: 'artisan',
    ability: 'dexterity',
    uses: { 'improve-footwear': 10 },
  },
  'cooks-utensils': {
    id: 'cooks-utensils',
    category: 'artisan',
    ability: 'wisdom',
    uses: { 'improve-flavor': 10, 'detect-bad-food': 15 },
  },
  'glassblowers-tools': {
    id: 'glassblowers-tools',
    category: 'artisan',
    ability: 'intelligence',
    uses: { 'read-glass': 15 },
  },
  'jewelers-tools': {
    id: 'jewelers-tools',
    category: 'artisan',
    ability: 'intelligence',
    uses: { 'appraise-gem': 15 },
  },
  'leatherworkers-tools': {
    id: 'leatherworkers-tools',
    category: 'artisan',
    ability: 'dexterity',
    uses: { 'decorate-leather': 10 },
  },
  'masons-tools': {
    id: 'masons-tools',
    category: 'artisan',
    ability: 'strength',
    uses: { 'chisel-stone': 10 },
  },
  'painters-supplies': {
    id: 'painters-supplies',
    category: 'artisan',
    ability: 'wisdom',
    uses: { 'paint-likeness': 10 },
  },
  'potters-tools': {
    id: 'potters-tools',
    category: 'artisan',
    ability: 'intelligence',
    uses: { 'read-ceramic': 15 },
  },
  'smiths-tools': {
    id: 'smiths-tools',
    category: 'artisan',
    ability: 'strength',
    uses: { 'pry-open': 20 },
  },
  'tinkers-tools': {
    id: 'tinkers-tools',
    category: 'artisan',
    ability: 'dexterity',
    uses: { 'assemble-scrap': 20 },
  },
  'weavers-tools': {
    id: 'weavers-tools',
    category: 'artisan',
    ability: 'dexterity',
    uses: { 'mend-clothing': 10, 'sew-design': 10 },
  },
  'woodcarvers-tools': {
    id: 'woodcarvers-tools',
    category: 'artisan',
    ability: 'dexterity',
    uses: { 'carve-pattern': 10 },
  },
  dice: { id: 'dice', category: 'gaming-set', ability: 'wisdom', uses: GAMES },
  dragonchess: {
    id: 'dragonchess',
    category: 'gaming-set',
    ability: 'wisdom',
    uses: GAMES,
  },
  'playing-cards': {
    id: 'playing-cards',
    category: 'gaming-set',
    ability: 'wisdom',
    uses: GAMES,
  },
  'three-dragon-ante': {
    id: 'three-dragon-ante',
    category: 'gaming-set',
    ability: 'wisdom',
    uses: GAMES,
  },
  bagpipes: {
    id: 'bagpipes',
    category: 'musical-instrument',
    ability: 'charisma',
    uses: MUSIC,
  },
  drum: {
    id: 'drum',
    category: 'musical-instrument',
    ability: 'charisma',
    uses: MUSIC,
  },
  dulcimer: {
    id: 'dulcimer',
    category: 'musical-instrument',
    ability: 'charisma',
    uses: MUSIC,
  },
  flute: {
    id: 'flute',
    category: 'musical-instrument',
    ability: 'charisma',
    uses: MUSIC,
  },
  horn: {
    id: 'horn',
    category: 'musical-instrument',
    ability: 'charisma',
    uses: MUSIC,
  },
  lute: {
    id: 'lute',
    category: 'musical-instrument',
    ability: 'charisma',
    uses: MUSIC,
  },
  lyre: {
    id: 'lyre',
    category: 'musical-instrument',
    ability: 'charisma',
    uses: MUSIC,
  },
  'pan-flute': {
    id: 'pan-flute',
    category: 'musical-instrument',
    ability: 'charisma',
    uses: MUSIC,
  },
  shawm: {
    id: 'shawm',
    category: 'musical-instrument',
    ability: 'charisma',
    uses: MUSIC,
  },
  viol: {
    id: 'viol',
    category: 'musical-instrument',
    ability: 'charisma',
    uses: MUSIC,
  },
  'disguise-kit': {
    id: 'disguise-kit',
    category: 'other',
    ability: 'charisma',
    uses: { 'apply-makeup': 10 },
  },
  'forgery-kit': {
    id: 'forgery-kit',
    category: 'other',
    ability: 'dexterity',
    uses: { 'mimic-handwriting': 15, 'duplicate-seal': 20 },
  },
  'herbalism-kit': {
    id: 'herbalism-kit',
    category: 'other',
    ability: 'intelligence',
    uses: { 'identify-plant': 10 },
  },
  'navigators-tools': {
    id: 'navigators-tools',
    category: 'other',
    ability: 'wisdom',
    uses: { 'plot-course': 10, 'determine-position': 15 },
  },
  'poisoners-kit': {
    id: 'poisoners-kit',
    category: 'other',
    ability: 'intelligence',
    uses: { 'detect-poison': 10 },
  },
  'thieves-tools': {
    id: 'thieves-tools',
    category: 'other',
    ability: 'dexterity',
    uses: { 'pick-lock': 15, 'disarm-trap': 15 },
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

/** The names of what the tools do, by the name they have in `uses`. */
export const TOOL_USE_NAMES: Readonly<Record<string, Name>> = {
  'identify-substance': {
    en: 'Identify a substance',
    fr: 'Identifier une substance',
  },
  'start-fire': { en: 'Start a fire', fr: 'Allumer un feu' },
  'detect-poisoned-drink': {
    en: 'Detect a poisoned drink',
    fr: 'Détecter une boisson empoisonnée',
  },
  'identify-alcohol': { en: 'Identify an alcohol', fr: 'Identifier un alcool' },
  'guard-against-forgery': {
    en: 'Write with flourishes that guard against forgery',
    fr: 'Écrire avec des ornements difficiles à contrefaire',
  },
  'seal-or-pry-open': {
    en: 'Seal or pry open a door or a container',
    fr: 'Sceller ou forcer une porte ou un contenant',
  },
  'draft-map': {
    en: 'Draft the map of a small area',
    fr: "Dresser la carte d'un petit endroit",
  },
  'improve-footwear': {
    en: 'Improve footwear for the next Acrobatics check',
    fr: "Améliorer des chaussures pour le prochain test d'acrobaties",
  },
  'improve-flavor': {
    en: 'Improve the flavor of food',
    fr: "Améliorer le goût d'un plat",
  },
  'detect-bad-food': {
    en: 'Detect spoiled or poisoned food',
    fr: 'Détecter un aliment avarié ou empoisonné',
  },
  'read-glass': {
    en: 'Discern what a glass object held in the past 24 hours',
    fr: "Deviner ce qu'un objet en verre a contenu depuis 24 heures",
  },
  'appraise-gem': { en: 'Discern the value of a gem', fr: 'Estimer une gemme' },
  'decorate-leather': {
    en: 'Add a design to a leather item',
    fr: 'Décorer un objet en cuir',
  },
  'chisel-stone': {
    en: 'Chisel a symbol or a hole in stone',
    fr: 'Graver un symbole ou percer un trou dans la pierre',
  },
  'paint-likeness': {
    en: 'Paint something seen, recognizably',
    fr: "Peindre ce que l'on a vu, de façon reconnaissable",
  },
  'read-ceramic': {
    en: 'Discern what a ceramic object held in the past 24 hours',
    fr: "Deviner ce qu'un objet en céramique a contenu depuis 24 heures",
  },
  'pry-open': {
    en: 'Pry open a door or a container',
    fr: 'Forcer une porte ou un contenant',
  },
  'assemble-scrap': {
    en: 'Assemble a Tiny item of scrap, for 1 minute',
    fr: 'Assembler un objet Très petit en bouts de ferraille, pour 1 minute',
  },
  'mend-clothing': {
    en: 'Mend a tear in clothing',
    fr: 'Raccommoder un vêtement',
  },
  'sew-design': { en: 'Sew a Tiny design', fr: 'Broder un Très petit motif' },
  'carve-pattern': {
    en: 'Carve a pattern in wood',
    fr: 'Sculpter un motif dans le bois',
  },
  'apply-makeup': { en: 'Apply makeup', fr: 'Maquiller' },
  'mimic-handwriting': {
    en: 'Mimic 10 words or fewer of a handwriting',
    fr: 'Imiter une écriture, sur 10 mots au plus',
  },
  'duplicate-seal': {
    en: 'Duplicate a wax seal',
    fr: 'Reproduire un sceau de cire',
  },
  'identify-plant': { en: 'Identify a plant', fr: 'Identifier une plante' },
  'plot-course': { en: 'Plot a course', fr: 'Tracer une route' },
  'determine-position': {
    en: 'Determine a position by stargazing',
    fr: "Faire le point d'après les étoiles",
  },
  'detect-poison': {
    en: 'Detect a poisoned object',
    fr: 'Détecter un objet empoisonné',
  },
  'pick-lock': { en: 'Pick a lock', fr: 'Crocheter une serrure' },
  'disarm-trap': { en: 'Disarm a trap', fr: 'Désamorcer un piège' },
  'discern-cheating': {
    en: 'Discern whether someone is cheating',
    fr: "Voir si quelqu'un triche",
  },
  'win-game': { en: 'Win the game', fr: 'Gagner la partie' },
  'play-known-tune': { en: 'Play a known tune', fr: 'Jouer un air connu' },
  'improvise-song': { en: 'Improvise a song', fr: 'Improviser une chanson' },
};
