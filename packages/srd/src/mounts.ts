import type { Name } from './lib/types.js';

const GP = 100;

/** An animal to ride, or to load. */
export interface Mount {
  id: string;
  /** In copper pieces. */
  cost: number;
  /** What it carries, in pounds. A team pulls more: see `teamCapacity`. */
  carry: number;
}

/** What animals pull on land. */
export interface LandVehicle {
  id: string;
  /** In copper pieces. */
  cost: number;
  /** In pounds. */
  weight: number;
}

/** A vehicle on the water or in the air. */
export interface Ship {
  id: string;
  /** In copper pieces. */
  cost: number;
  /** In miles per hour. */
  speed: number;
  /** The least it takes to sail it. */
  crew: number;
  passengers: number;
  /** In tons. */
  cargo: number;
  armorClass: number;
  hitPoints: number;
  /** The least damage that harms it at once; 0 without a threshold. */
  threshold: number;
}

/** The mounts of the SRD. Their statistics are those of a monster. */
export const MOUNTS = {
  camel: { id: 'camel', cost: 50 * GP, carry: 450 },
  elephant: { id: 'elephant', cost: 200 * GP, carry: 1320 },
  'draft-horse': { id: 'draft-horse', cost: 50 * GP, carry: 540 },
  'riding-horse': { id: 'riding-horse', cost: 75 * GP, carry: 480 },
  mastiff: { id: 'mastiff', cost: 25 * GP, carry: 195 },
  mule: { id: 'mule', cost: 8 * GP, carry: 420 },
  pony: { id: 'pony', cost: 30 * GP, carry: 225 },
  warhorse: { id: 'warhorse', cost: 400 * GP, carry: 540 },
} satisfies Record<string, Mount>;

export const LAND_VEHICLES = {
  carriage: { id: 'carriage', cost: 100 * GP, weight: 600 },
  cart: { id: 'cart', cost: 15 * GP, weight: 200 },
  chariot: { id: 'chariot', cost: 250 * GP, weight: 100 },
  sled: { id: 'sled', cost: 20 * GP, weight: 300 },
  wagon: { id: 'wagon', cost: 35 * GP, weight: 400 },
} satisfies Record<string, LandVehicle>;

export const SHIPS = {
  airship: {
    id: 'airship',
    cost: 40000 * GP,
    speed: 8,
    crew: 10,
    passengers: 20,
    cargo: 1,
    armorClass: 13,
    hitPoints: 300,
    threshold: 0,
  },
  galley: {
    id: 'galley',
    cost: 30000 * GP,
    speed: 4,
    crew: 80,
    passengers: 0,
    cargo: 150,
    armorClass: 15,
    hitPoints: 500,
    threshold: 20,
  },
  keelboat: {
    id: 'keelboat',
    cost: 3000 * GP,
    speed: 1,
    crew: 1,
    passengers: 6,
    cargo: 0.5,
    armorClass: 15,
    hitPoints: 100,
    threshold: 10,
  },
  longship: {
    id: 'longship',
    cost: 10000 * GP,
    speed: 3,
    crew: 40,
    passengers: 150,
    cargo: 10,
    armorClass: 15,
    hitPoints: 300,
    threshold: 15,
  },
  rowboat: {
    id: 'rowboat',
    cost: 50 * GP,
    speed: 1.5,
    crew: 1,
    passengers: 3,
    cargo: 0,
    armorClass: 11,
    hitPoints: 50,
    threshold: 0,
  },
  'sailing-ship': {
    id: 'sailing-ship',
    cost: 10000 * GP,
    speed: 2,
    crew: 20,
    passengers: 20,
    cargo: 100,
    armorClass: 15,
    hitPoints: 300,
    threshold: 15,
  },
  warship: {
    id: 'warship',
    cost: 25000 * GP,
    speed: 2.5,
    crew: 60,
    passengers: 60,
    cargo: 200,
    armorClass: 15,
    hitPoints: 500,
    threshold: 20,
  },
} satisfies Record<string, Ship>;

export type MountId = keyof typeof MOUNTS;
export type VehicleId = keyof typeof LAND_VEHICLES | keyof typeof SHIPS;

export const MOUNT_NAMES: Readonly<Record<MountId | VehicleId, Name>> = {
  camel: { en: 'Camel', fr: 'Chameau' },
  elephant: { en: 'Elephant', fr: 'Éléphant' },
  'draft-horse': { en: 'Draft Horse', fr: 'Cheval de trait' },
  'riding-horse': { en: 'Riding Horse', fr: 'Cheval de selle' },
  mastiff: { en: 'Mastiff', fr: 'Molosse' },
  mule: { en: 'Mule', fr: 'Mule' },
  pony: { en: 'Pony', fr: 'Poney' },
  warhorse: { en: 'Warhorse', fr: 'Cheval de guerre' },
  carriage: { en: 'Carriage', fr: 'Carrosse' },
  cart: { en: 'Cart', fr: 'Charrette' },
  chariot: { en: 'Chariot', fr: 'Char' },
  sled: { en: 'Sled', fr: 'Traîneau' },
  wagon: { en: 'Wagon', fr: 'Chariot' },
  airship: { en: 'Airship', fr: 'Navire volant' },
  galley: { en: 'Galley', fr: 'Galère' },
  keelboat: { en: 'Keelboat', fr: 'Bateau à quille' },
  longship: { en: 'Longship', fr: 'Drakkar' },
  rowboat: { en: 'Rowboat', fr: 'Barque' },
  'sailing-ship': { en: 'Sailing Ship', fr: 'Voilier' },
  warship: { en: 'Warship', fr: 'Navire de guerre' },
};
