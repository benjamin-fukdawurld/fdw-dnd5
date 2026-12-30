import type { Item, ItemCategory } from '@fdw-dnd5/equipment';
import { ARMOR_NAMES } from './armors.js';
import type { Name } from './lib/types.js';
import { POISONS, POISON_NAMES, type PoisonId } from './poisons.js';
import { TOOL_NAMES } from './tools.js';
import { WEAPON_NAMES } from './weapons.js';

const SP = 10;
const GP = 100;

type Kind = Omit<Item, 'id'>;

/** An item of a category, from its cost in copper pieces and its weight. */
const of =
  (category: ItemCategory) =>
  (
    cost: number,
    weight: number,
    more: Omit<Kind, 'category' | 'cost' | 'weight'> = {},
  ): Kind => ({ category, cost, weight, ...more });

const weapon = of('weapon');
const armor = of('armor');
const shield = of('shield');
const tool = of('tool');
const ammunition = of('ammunition');
const focus = of('focus');
const pack = of('pack');
const gear = of('gear');

/** The poisons, by the dose; the basic one has its own line below. */
const POISON_KINDS = Object.fromEntries(
  Object.values(POISONS).map(({ id, cost }) => [id, gear(cost, 0)]),
) as Record<PoisonId, Kind>;

const KINDS = {
  ...POISON_KINDS,
  club: weapon(SP, 2, {
    crafting: { tools: ['carpenters-tools', 'woodcarvers-tools'] },
  }),
  dagger: weapon(2 * GP, 1, { crafting: { tools: ['smiths-tools'] } }),
  greatclub: weapon(2 * SP, 10, {
    crafting: { tools: ['carpenters-tools', 'woodcarvers-tools'] },
  }),
  handaxe: weapon(5 * GP, 2, { crafting: { tools: ['smiths-tools'] } }),
  javelin: weapon(5 * SP, 2, { crafting: { tools: ['smiths-tools'] } }),
  'light-hammer': weapon(2 * GP, 2, { crafting: { tools: ['smiths-tools'] } }),
  mace: weapon(5 * GP, 4, { crafting: { tools: ['smiths-tools'] } }),
  quarterstaff: weapon(2 * SP, 4, {
    crafting: { tools: ['carpenters-tools', 'woodcarvers-tools'] },
  }),
  sickle: weapon(GP, 2, { crafting: { tools: ['smiths-tools'] } }),
  spear: weapon(GP, 3, { crafting: { tools: ['smiths-tools'] } }),
  dart: weapon(5, 0.25, { crafting: { tools: ['woodcarvers-tools'] } }),
  'light-crossbow': weapon(25 * GP, 5, {
    crafting: { tools: ['woodcarvers-tools'] },
  }),
  shortbow: weapon(25 * GP, 2, { crafting: { tools: ['woodcarvers-tools'] } }),
  sling: weapon(SP, 0, { crafting: { tools: ['leatherworkers-tools'] } }),
  battleaxe: weapon(10 * GP, 4, { crafting: { tools: ['smiths-tools'] } }),
  flail: weapon(10 * GP, 2, { crafting: { tools: ['smiths-tools'] } }),
  glaive: weapon(20 * GP, 6, { crafting: { tools: ['smiths-tools'] } }),
  greataxe: weapon(30 * GP, 7, { crafting: { tools: ['smiths-tools'] } }),
  greatsword: weapon(50 * GP, 6, { crafting: { tools: ['smiths-tools'] } }),
  halberd: weapon(20 * GP, 6, { crafting: { tools: ['smiths-tools'] } }),
  lance: weapon(10 * GP, 6, { crafting: { tools: ['smiths-tools'] } }),
  longsword: weapon(15 * GP, 3, { crafting: { tools: ['smiths-tools'] } }),
  maul: weapon(10 * GP, 10, { crafting: { tools: ['smiths-tools'] } }),
  morningstar: weapon(15 * GP, 4, { crafting: { tools: ['smiths-tools'] } }),
  pike: weapon(5 * GP, 18, { crafting: { tools: ['smiths-tools'] } }),
  rapier: weapon(25 * GP, 2, { crafting: { tools: ['smiths-tools'] } }),
  scimitar: weapon(25 * GP, 3, { crafting: { tools: ['smiths-tools'] } }),
  shortsword: weapon(10 * GP, 2, { crafting: { tools: ['smiths-tools'] } }),
  trident: weapon(5 * GP, 4, { crafting: { tools: ['smiths-tools'] } }),
  'war-pick': weapon(5 * GP, 2, { crafting: { tools: ['smiths-tools'] } }),
  warhammer: weapon(15 * GP, 5, { crafting: { tools: ['smiths-tools'] } }),
  whip: weapon(2 * GP, 3, { crafting: { tools: ['leatherworkers-tools'] } }),
  blowgun: weapon(10 * GP, 1, { crafting: { tools: ['woodcarvers-tools'] } }),
  'hand-crossbow': weapon(75 * GP, 3, {
    crafting: { tools: ['woodcarvers-tools'] },
  }),
  'heavy-crossbow': weapon(50 * GP, 18, {
    crafting: { tools: ['woodcarvers-tools'] },
  }),
  longbow: weapon(50 * GP, 2, { crafting: { tools: ['woodcarvers-tools'] } }),
  musket: weapon(500 * GP, 10, { crafting: { tools: ['tinkers-tools'] } }),
  pistol: weapon(250 * GP, 3, { crafting: { tools: ['tinkers-tools'] } }),
  'leather-armor': armor(10 * GP, 10, {
    crafting: { tools: ['leatherworkers-tools'] },
  }),
  'padded-armor': armor(5 * GP, 8, { crafting: { tools: ['weavers-tools'] } }),
  'studded-leather-armor': armor(45 * GP, 13, {
    crafting: { tools: ['leatherworkers-tools'] },
  }),
  'hide-armor': armor(10 * GP, 12, {
    crafting: { tools: ['leatherworkers-tools'] },
  }),
  'chain-shirt': armor(50 * GP, 20, { crafting: { tools: ['smiths-tools'] } }),
  breastplate: armor(400 * GP, 20, { crafting: { tools: ['smiths-tools'] } }),
  'scale-mail': armor(50 * GP, 45, { crafting: { tools: ['smiths-tools'] } }),
  'half-plate-armor': armor(750 * GP, 40, {
    crafting: { tools: ['smiths-tools'] },
  }),
  'ring-mail': armor(30 * GP, 40, { crafting: { tools: ['smiths-tools'] } }),
  'chain-mail': armor(75 * GP, 55, { crafting: { tools: ['smiths-tools'] } }),
  'splint-armor': armor(200 * GP, 60, {
    crafting: { tools: ['smiths-tools'] },
  }),
  'plate-armor': armor(1500 * GP, 65, {
    crafting: { tools: ['smiths-tools'] },
  }),
  shield: shield(10 * GP, 6),
  'alchemists-supplies': tool(50 * GP, 8),
  'brewers-supplies': tool(20 * GP, 9),
  'calligraphers-supplies': tool(10 * GP, 5),
  'carpenters-tools': tool(8 * GP, 6),
  'cartographers-tools': tool(15 * GP, 6),
  'cobblers-tools': tool(5 * GP, 5),
  'cooks-utensils': tool(GP, 8),
  'glassblowers-tools': tool(30 * GP, 5),
  'jewelers-tools': tool(25 * GP, 2),
  'leatherworkers-tools': tool(5 * GP, 5),
  'masons-tools': tool(10 * GP, 8),
  'painters-supplies': tool(10 * GP, 5),
  'potters-tools': tool(10 * GP, 3),
  'smiths-tools': tool(20 * GP, 8),
  'tinkers-tools': tool(50 * GP, 10),
  'weavers-tools': tool(GP, 5),
  'woodcarvers-tools': tool(GP, 5),
  dice: tool(SP, 0),
  dragonchess: tool(GP, 0),
  'playing-cards': tool(5 * SP, 0),
  'three-dragon-ante': tool(GP, 0),
  bagpipes: tool(30 * GP, 6),
  drum: tool(6 * GP, 3),
  dulcimer: tool(25 * GP, 10),
  flute: tool(2 * GP, 1),
  horn: tool(3 * GP, 2),
  lute: tool(35 * GP, 2),
  lyre: tool(30 * GP, 2),
  'pan-flute': tool(12 * GP, 2),
  shawm: tool(2 * GP, 1),
  viol: tool(30 * GP, 1),
  'disguise-kit': tool(25 * GP, 3),
  'forgery-kit': tool(15 * GP, 5),
  'herbalism-kit': tool(5 * GP, 3),
  'navigators-tools': tool(25 * GP, 2),
  'poisoners-kit': tool(50 * GP, 2),
  'thieves-tools': tool(25 * GP, 1),
  arrow: ammunition(GP, 1, {
    bundle: 20,
    crafting: { tools: ['woodcarvers-tools'] },
  }),
  bolt: ammunition(GP, 1.5, {
    bundle: 20,
    crafting: { tools: ['woodcarvers-tools'] },
  }),
  'firearm-bullet': ammunition(3 * GP, 2, {
    bundle: 10,
    crafting: { tools: ['smiths-tools'] },
  }),
  'sling-bullet': ammunition(4, 1.5, {
    bundle: 20,
    crafting: { tools: ['smiths-tools'] },
  }),
  needle: ammunition(GP, 1, {
    bundle: 50,
    crafting: { tools: ['woodcarvers-tools'] },
  }),
  'arcane-crystal': focus(10 * GP, 1, {
    crafting: { tools: ['jewelers-tools', 'woodcarvers-tools'] },
  }),
  'arcane-orb': focus(20 * GP, 3, {
    crafting: { tools: ['jewelers-tools', 'woodcarvers-tools'] },
  }),
  'arcane-rod': focus(10 * GP, 2, {
    crafting: { tools: ['jewelers-tools', 'woodcarvers-tools'] },
  }),
  'arcane-staff': focus(5 * GP, 4, {
    usableAs: 'quarterstaff',
    crafting: { tools: ['jewelers-tools', 'woodcarvers-tools'] },
  }),
  'arcane-wand': focus(10 * GP, 1, {
    crafting: { tools: ['jewelers-tools', 'woodcarvers-tools'] },
  }),
  'sprig-of-mistletoe': focus(GP, 0, {
    crafting: { tools: ['painters-supplies', 'woodcarvers-tools'] },
  }),
  'wooden-staff': focus(5 * GP, 4, {
    usableAs: 'quarterstaff',
    crafting: { tools: ['painters-supplies', 'woodcarvers-tools'] },
  }),
  'yew-wand': focus(10 * GP, 1, {
    crafting: { tools: ['painters-supplies', 'woodcarvers-tools'] },
  }),
  amulet: focus(5 * GP, 1, {
    crafting: { tools: ['jewelers-tools', 'painters-supplies'] },
  }),
  emblem: focus(5 * GP, 0, {
    crafting: { tools: ['jewelers-tools', 'painters-supplies'] },
  }),
  reliquary: focus(5 * GP, 2, {
    crafting: { tools: ['jewelers-tools', 'painters-supplies'] },
  }),
  'burglars-pack': pack(16 * GP, 42, {
    contents: {
      backpack: 1,
      'ball-bearings': 1,
      bell: 1,
      candle: 10,
      crowbar: 1,
      'hooded-lantern': 1,
      oil: 7,
      rations: 5,
      rope: 1,
      tinderbox: 1,
      waterskin: 1,
    },
  }),
  'diplomats-pack': pack(39 * GP, 39, {
    contents: {
      chest: 1,
      'fine-clothes': 1,
      ink: 1,
      'ink-pen': 5,
      lamp: 1,
      'map-or-scroll-case': 2,
      oil: 4,
      paper: 5,
      parchment: 5,
      perfume: 1,
      tinderbox: 1,
    },
  }),
  'dungeoneers-pack': pack(12 * GP, 55, {
    contents: {
      backpack: 1,
      caltrops: 1,
      crowbar: 1,
      oil: 2,
      rations: 10,
      rope: 1,
      tinderbox: 1,
      torch: 10,
      waterskin: 1,
    },
  }),
  'entertainers-pack': pack(40 * GP, 58.5, {
    contents: {
      backpack: 1,
      bedroll: 1,
      bell: 1,
      'bullseye-lantern': 1,
      costume: 3,
      mirror: 1,
      oil: 8,
      rations: 9,
      tinderbox: 1,
      waterskin: 1,
    },
  }),
  'explorers-pack': pack(10 * GP, 55, {
    contents: {
      backpack: 1,
      bedroll: 1,
      oil: 2,
      rations: 10,
      rope: 1,
      tinderbox: 1,
      torch: 10,
      waterskin: 1,
    },
  }),
  'priests-pack': pack(33 * GP, 29, {
    contents: {
      backpack: 1,
      blanket: 1,
      'holy-water': 1,
      lamp: 1,
      rations: 7,
      robe: 1,
      tinderbox: 1,
    },
  }),
  'scholars-pack': pack(40 * GP, 22, {
    contents: {
      backpack: 1,
      book: 1,
      ink: 1,
      'ink-pen': 1,
      lamp: 1,
      oil: 10,
      parchment: 10,
      tinderbox: 1,
    },
  }),
  backpack: gear(2 * GP, 5, {
    holds: { pounds: 30, cubicFeet: 1 },
    crafting: { tools: ['leatherworkers-tools'] },
  }),
  barrel: gear(2 * GP, 70, {
    holds: { cubicFeet: 4, pints: 320 },
    crafting: { tools: ['carpenters-tools'] },
  }),
  basket: gear(4 * SP, 2, {
    holds: { pounds: 40, cubicFeet: 2 },
    crafting: { tools: ['weavers-tools'] },
  }),
  bucket: gear(5, 2, {
    holds: { cubicFeet: 0.5 },
    crafting: { tools: ['smiths-tools'] },
  }),
  chest: gear(5 * GP, 25, {
    holds: { cubicFeet: 12 },
    crafting: { tools: ['carpenters-tools'] },
  }),
  'crossbow-bolt-case': gear(GP, 1, {
    holds: { only: { bolt: 20 } },
    crafting: { tools: ['leatherworkers-tools'] },
  }),
  'map-or-scroll-case': gear(GP, 1, {
    holds: { only: { paper: 10, parchment: 5 } },
    crafting: { tools: ['leatherworkers-tools'] },
  }),
  pouch: gear(5 * SP, 1, {
    holds: { pounds: 6, cubicFeet: 0.2 },
    crafting: { tools: ['leatherworkers-tools'] },
  }),
  quiver: gear(GP, 1, {
    holds: { only: { arrow: 20 } },
    crafting: { tools: ['leatherworkers-tools'] },
  }),
  sack: gear(1, 0.5, {
    holds: { pounds: 30, cubicFeet: 1 },
    crafting: { tools: ['weavers-tools'] },
  }),
  flask: gear(2, 1, {
    holds: { pints: 1 },
    crafting: { tools: ['tinkers-tools'] },
  }),
  'glass-bottle': gear(2 * GP, 2, {
    holds: { pints: 1.5 },
    crafting: { tools: ['glassblowers-tools'] },
  }),
  'iron-pot': gear(2 * GP, 10, {
    holds: { pints: 8 },
    crafting: { tools: ['smiths-tools'] },
  }),
  jug: gear(2, 4, {
    holds: { pints: 8 },
    crafting: { tools: ['potters-tools'] },
  }),
  vial: gear(GP, 0, {
    holds: { pints: 0.25 },
    crafting: { tools: ['glassblowers-tools'] },
  }),
  waterskin: gear(2 * SP, 5, {
    holds: { pints: 4 },
    crafting: { tools: ['leatherworkers-tools'] },
  }),
  acid: gear(25 * GP, 1, { crafting: { tools: ['alchemists-supplies'] } }),
  'alchemists-fire': gear(50 * GP, 1, {
    crafting: { tools: ['alchemists-supplies'] },
  }),
  antitoxin: gear(50 * GP, 0, {
    crafting: { tools: ['brewers-supplies', 'herbalism-kit'] },
  }),
  'ball-bearings': gear(GP, 2, { crafting: { tools: ['smiths-tools'] } }),
  'basic-poison': gear(100 * GP, 0, { crafting: { tools: ['poisoners-kit'] } }),
  bedroll: gear(GP, 7, { crafting: { tools: ['weavers-tools'] } }),
  bell: gear(GP, 0, { crafting: { tools: ['tinkers-tools'] } }),
  blanket: gear(5 * SP, 3, { crafting: { tools: ['weavers-tools'] } }),
  'block-and-tackle': gear(GP, 5, { crafting: { tools: ['masons-tools'] } }),
  book: gear(25 * GP, 5),
  'bullseye-lantern': gear(10 * GP, 2, {
    crafting: { tools: ['tinkers-tools'] },
  }),
  caltrops: gear(GP, 2, { crafting: { tools: ['smiths-tools'] } }),
  candle: gear(1, 0, { crafting: { tools: ['herbalism-kit'] } }),
  chain: gear(5 * GP, 10, { crafting: { tools: ['smiths-tools'] } }),
  'climbers-kit': gear(25 * GP, 12, {
    crafting: { tools: ['cobblers-tools'] },
  }),
  'component-pouch': gear(25 * GP, 2, {
    crafting: { tools: ['alchemists-supplies'] },
  }),
  costume: gear(5 * GP, 4, { crafting: { tools: ['disguise-kit'] } }),
  crowbar: gear(2 * GP, 5, { crafting: { tools: ['smiths-tools'] } }),
  'exotic-saddle': gear(60 * GP, 40),
  feed: gear(5, 10),
  'fine-clothes': gear(15 * GP, 6, { crafting: { tools: ['weavers-tools'] } }),
  'grappling-hook': gear(2 * GP, 4, { crafting: { tools: ['smiths-tools'] } }),
  'healers-kit': gear(5 * GP, 3, { crafting: { tools: ['herbalism-kit'] } }),
  'holy-water': gear(25 * GP, 1),
  'hooded-lantern': gear(5 * GP, 2, { crafting: { tools: ['tinkers-tools'] } }),
  'hunting-trap': gear(5 * GP, 25, { crafting: { tools: ['tinkers-tools'] } }),
  ink: gear(10 * GP, 0, { crafting: { tools: ['calligraphers-supplies'] } }),
  'ink-pen': gear(2, 0, { crafting: { tools: ['woodcarvers-tools'] } }),
  'iron-spikes': gear(GP, 5, {
    bundle: 10,
    crafting: { tools: ['smiths-tools'] },
  }),
  ladder: gear(SP, 25, { crafting: { tools: ['carpenters-tools'] } }),
  lamp: gear(5 * SP, 1, { crafting: { tools: ['potters-tools'] } }),
  lock: gear(10 * GP, 1, { crafting: { tools: ['tinkers-tools'] } }),
  'magnifying-glass': gear(100 * GP, 0, {
    crafting: { tools: ['glassblowers-tools'] },
  }),
  manacles: gear(2 * GP, 6, { crafting: { tools: ['tinkers-tools'] } }),
  map: gear(GP, 0, { crafting: { tools: ['cartographers-tools'] } }),
  'military-saddle': gear(20 * GP, 30),
  mirror: gear(5 * GP, 0.5, { crafting: { tools: ['tinkers-tools'] } }),
  net: gear(GP, 3, { crafting: { tools: ['weavers-tools'] } }),
  oil: gear(SP, 1, { crafting: { tools: ['alchemists-supplies'] } }),
  paper: gear(2 * SP, 0, { crafting: { tools: ['alchemists-supplies'] } }),
  parchment: gear(SP, 0, { crafting: { tools: ['leatherworkers-tools'] } }),
  perfume: gear(5 * GP, 0, { crafting: { tools: ['alchemists-supplies'] } }),
  pole: gear(5, 7, { crafting: { tools: ['carpenters-tools'] } }),
  'portable-ram': gear(4 * GP, 35, {
    crafting: { tools: ['carpenters-tools'] },
  }),
  'potion-of-healing': gear(50 * GP, 0.5, {
    crafting: { tools: ['herbalism-kit'], days: 1 },
  }),
  rations: gear(5 * SP, 2, { crafting: { tools: ['cooks-utensils'] } }),
  'riding-saddle': gear(10 * GP, 25),
  robe: gear(GP, 4, { crafting: { tools: ['weavers-tools'] } }),
  rope: gear(GP, 5, { crafting: { tools: ['weavers-tools'] } }),
  shovel: gear(2 * GP, 5, { crafting: { tools: ['tinkers-tools'] } }),
  'signal-whistle': gear(5, 0, { crafting: { tools: ['tinkers-tools'] } }),
  'spell-scroll-cantrip': gear(30 * GP, 0),
  'spell-scroll-1': gear(50 * GP, 0),
  // The SRD gives no price: that of a book.
  spellbook: gear(25 * GP, 3),
  spyglass: gear(1000 * GP, 1, { crafting: { tools: ['glassblowers-tools'] } }),
  string: gear(SP, 0, { crafting: { tools: ['weavers-tools'] } }),
  tent: gear(2 * GP, 20, { crafting: { tools: ['weavers-tools'] } }),
  tinderbox: gear(5 * SP, 1, { crafting: { tools: ['tinkers-tools'] } }),
  torch: gear(1, 1, { crafting: { tools: ['carpenters-tools'] } }),
  'travelers-clothes': gear(2 * GP, 4, {
    crafting: { tools: ['weavers-tools'] },
  }),
} satisfies Record<string, Kind>;

export type ItemId = keyof typeof KINDS;

/**
 * The equipment of the SRD that one can carry, by id: the weapons, the armors
 * and the tools under the id they have in their own entries, the ammunition,
 * the focuses, the packs, then the containers and the rest.
 */
export const ITEMS = Object.fromEntries(
  Object.entries(KINDS).map(([id, kind]) => [id, { id, ...kind }]),
) as Readonly<Record<ItemId, Item>>;

export const ITEM_NAMES: Readonly<Record<ItemId, Name>> = {
  ...POISON_NAMES,
  ...WEAPON_NAMES,
  ...ARMOR_NAMES,
  ...TOOL_NAMES,
  arrow: { en: 'Arrow', fr: 'Flèche' },
  bolt: { en: 'Bolt', fr: 'Carreau' },
  'firearm-bullet': { en: 'Firearm Bullet', fr: "Balle d'arme à feu" },
  'sling-bullet': { en: 'Sling Bullet', fr: 'Bille de fronde' },
  needle: { en: 'Needle', fr: 'Aiguille' },
  'arcane-crystal': { en: 'Crystal', fr: 'Cristal' },
  'arcane-orb': { en: 'Orb', fr: 'Orbe' },
  'arcane-rod': { en: 'Rod', fr: 'Sceptre' },
  'arcane-staff': { en: 'Arcane Staff', fr: 'Bâton arcanique' },
  'arcane-wand': { en: 'Wand', fr: 'Baguette' },
  'sprig-of-mistletoe': { en: 'Sprig of Mistletoe', fr: 'Branche de gui' },
  'wooden-staff': { en: 'Wooden Staff', fr: 'Bâton druidique' },
  'yew-wand': { en: 'Yew Wand', fr: "Baguette d'if" },
  amulet: { en: 'Amulet', fr: 'Amulette' },
  emblem: { en: 'Emblem', fr: 'Emblème' },
  reliquary: { en: 'Reliquary', fr: 'Reliquaire' },
  'burglars-pack': { en: "Burglar's Pack", fr: 'Sac de cambrioleur' },
  'diplomats-pack': { en: "Diplomat's Pack", fr: 'Sac de diplomate' },
  'dungeoneers-pack': {
    en: "Dungeoneer's Pack",
    fr: "Sac d'exploration souterraine",
  },
  'entertainers-pack': { en: "Entertainer's Pack", fr: "Sac d'artiste" },
  'explorers-pack': { en: "Explorer's Pack", fr: "Sac d'explorateur" },
  'priests-pack': { en: "Priest's Pack", fr: "Sac d'ecclésiastique" },
  'scholars-pack': { en: "Scholar's Pack", fr: "Sac d'érudit" },
  backpack: { en: 'Backpack', fr: 'Sac à dos' },
  barrel: { en: 'Barrel', fr: 'Tonneau' },
  basket: { en: 'Basket', fr: 'Panier' },
  bucket: { en: 'Bucket', fr: 'Seau' },
  chest: { en: 'Chest', fr: 'Coffre' },
  'crossbow-bolt-case': { en: 'Crossbow Bolt Case', fr: 'Étui à carreaux' },
  'map-or-scroll-case': {
    en: 'Map or Scroll Case',
    fr: 'Étui à cartes ou parchemins',
  },
  pouch: { en: 'Pouch', fr: 'Bourse' },
  quiver: { en: 'Quiver', fr: 'Carquois' },
  sack: { en: 'Sack', fr: 'Sac' },
  flask: { en: 'Flask', fr: 'Flasque' },
  'glass-bottle': { en: 'Glass Bottle', fr: 'Bouteille en verre' },
  'iron-pot': { en: 'Iron Pot', fr: 'Marmite en fer' },
  jug: { en: 'Jug', fr: 'Cruche' },
  vial: { en: 'Vial', fr: 'Fiole' },
  waterskin: { en: 'Waterskin', fr: 'Outre' },
  acid: { en: 'Acid', fr: 'Acide' },
  'alchemists-fire': { en: "Alchemist's Fire", fr: 'Feu grégeois' },
  antitoxin: { en: 'Antitoxin', fr: 'Antitoxine' },
  'ball-bearings': { en: 'Ball Bearings', fr: "Billes d'acier" },
  bedroll: { en: 'Bedroll', fr: 'Sac de couchage' },
  bell: { en: 'Bell', fr: 'Cloche' },
  blanket: { en: 'Blanket', fr: 'Couverture' },
  'block-and-tackle': { en: 'Block and Tackle', fr: 'Palan' },
  book: { en: 'Book', fr: 'Livre' },
  'bullseye-lantern': { en: 'Bullseye Lantern', fr: 'Lanterne sourde' },
  caltrops: { en: 'Caltrops', fr: 'Chausse-trapes' },
  candle: { en: 'Candle', fr: 'Bougie' },
  chain: { en: 'Chain', fr: 'Chaîne' },
  'climbers-kit': { en: "Climber's Kit", fr: "Matériel d'escalade" },
  'component-pouch': { en: 'Component Pouch', fr: 'Sacoche à composantes' },
  costume: { en: 'Costume', fr: 'Costume' },
  crowbar: { en: 'Crowbar', fr: 'Pied-de-biche' },
  'exotic-saddle': { en: 'Exotic Saddle', fr: 'Selle exotique' },
  feed: { en: 'Feed (1 day)', fr: 'Fourrage (1 jour)' },
  'fine-clothes': { en: 'Fine Clothes', fr: 'Beaux habits' },
  'grappling-hook': { en: 'Grappling Hook', fr: 'Grappin' },
  'healers-kit': { en: "Healer's Kit", fr: 'Trousse de soins' },
  'holy-water': { en: 'Holy Water', fr: 'Eau bénite' },
  'hooded-lantern': { en: 'Hooded Lantern', fr: 'Lanterne à capuchon' },
  'hunting-trap': { en: 'Hunting Trap', fr: 'Piège de chasse' },
  ink: { en: 'Ink', fr: 'Encre' },
  'ink-pen': { en: 'Ink Pen', fr: 'Plume' },
  'iron-spikes': { en: 'Iron Spike', fr: 'Pointe en fer' },
  ladder: { en: 'Ladder', fr: 'Échelle' },
  lamp: { en: 'Lamp', fr: 'Lampe' },
  lock: { en: 'Lock', fr: 'Cadenas' },
  'magnifying-glass': { en: 'Magnifying Glass', fr: 'Loupe' },
  manacles: { en: 'Manacles', fr: 'Menottes' },
  map: { en: 'Map', fr: 'Carte' },
  'military-saddle': { en: 'Military Saddle', fr: 'Selle militaire' },
  mirror: { en: 'Mirror', fr: 'Miroir' },
  net: { en: 'Net', fr: 'Filet' },
  oil: { en: 'Oil', fr: 'Huile' },
  paper: { en: 'Paper', fr: 'Papier' },
  parchment: { en: 'Parchment', fr: 'Parchemin' },
  perfume: { en: 'Perfume', fr: 'Parfum' },
  pole: { en: 'Pole', fr: 'Perche' },
  'portable-ram': { en: 'Portable Ram', fr: 'Bélier portatif' },
  'potion-of-healing': { en: 'Potion of Healing', fr: 'Potion de soins' },
  rations: { en: 'Rations (1 day)', fr: 'Rations (1 jour)' },
  'riding-saddle': { en: 'Riding Saddle', fr: "Selle d'équitation" },
  robe: { en: 'Robe', fr: 'Robe' },
  rope: { en: 'Rope', fr: 'Corde' },
  shovel: { en: 'Shovel', fr: 'Pelle' },
  'signal-whistle': { en: 'Signal Whistle', fr: 'Sifflet' },
  'spell-scroll-cantrip': {
    en: 'Spell Scroll (Cantrip)',
    fr: 'Parchemin de sort (sort mineur)',
  },
  'spell-scroll-1': {
    en: 'Spell Scroll (Level 1)',
    fr: 'Parchemin de sort (niveau 1)',
  },
  spellbook: { en: 'Spellbook', fr: 'Grimoire' },
  spyglass: { en: 'Spyglass', fr: 'Longue-vue' },
  string: { en: 'String', fr: 'Ficelle' },
  tent: { en: 'Tent', fr: 'Tente' },
  tinderbox: { en: 'Tinderbox', fr: 'Boîte à amadou' },
  torch: { en: 'Torch', fr: 'Torche' },
  'travelers-clothes': { en: "Traveler's Clothes", fr: 'Habits de voyage' },
};
