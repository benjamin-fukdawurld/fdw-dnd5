import type { Poison } from '@fdw-dnd5/combat';
import type { Duration } from '@fdw-dnd5/effects';
import type { Name } from './lib/types.js';

const GP = 100;

const hours = (amount: number): Duration => ({ amount, unit: 'hour' });
const MINUTE: Duration = { amount: 1, unit: 'minute' };

/** A poison, and the price of a dose in copper pieces. */
type Dose = Omit<Poison, 'id'> & { cost: number };

const DOSES = {
  'basic-poison': {
    cost: 100 * GP,
    kind: 'injury',
    difficulty: null,
    damage: '1d4',
    keeps: MINUTE,
    pieces: 3,
  },
  'assassins-blood': {
    cost: 150 * GP,
    kind: 'ingested',
    difficulty: 10,
    damage: '1d12',
    half: true,
    poisoned: { lasts: hours(24) },
  },
  'burnt-othur-fumes': {
    cost: 500 * GP,
    kind: 'inhaled',
    difficulty: 13,
    damage: '3d6',
    relapse: { on: 'turn-start', damage: '1d6', successes: 3 },
  },
  'crawler-mucus': {
    cost: 200 * GP,
    kind: 'contact',
    difficulty: 13,
    poisoned: { lasts: MINUTE, conditions: ['paralyzed'], repeatsSave: true },
  },
  'essence-of-ether': {
    cost: 300 * GP,
    kind: 'inhaled',
    difficulty: 15,
    poisoned: {
      lasts: hours(8),
      conditions: ['unconscious'],
      wakes: ['damage', 'shake'],
    },
  },
  malice: {
    cost: 250 * GP,
    kind: 'inhaled',
    difficulty: 15,
    poisoned: { lasts: hours(1), conditions: ['blinded'] },
  },
  'midnight-tears': {
    cost: 1500 * GP,
    kind: 'ingested',
    difficulty: 17,
    damage: '9d6',
    half: true,
    waits: 'midnight',
  },
  'oil-of-taggit': {
    cost: 400 * GP,
    kind: 'contact',
    difficulty: 13,
    poisoned: {
      lasts: hours(24),
      conditions: ['unconscious'],
      wakes: ['damage'],
    },
  },
  'pale-tincture': {
    cost: 250 * GP,
    kind: 'ingested',
    difficulty: 16,
    damage: '1d6',
    unhealable: true,
    poisoned: {},
    relapse: { on: 'dawn', damage: '1d6', successes: 7 },
  },
  'purple-worm-poison': {
    cost: 2000 * GP,
    kind: 'injury',
    difficulty: 21,
    damage: '10d6',
    half: true,
  },
  'serpent-venom': {
    cost: 200 * GP,
    kind: 'injury',
    difficulty: 11,
    damage: '3d6',
    half: true,
  },
  'spiders-sting': {
    cost: 200 * GP,
    kind: 'injury',
    difficulty: 13,
    poisoned: {
      lasts: hours(1),
      worse: ['unconscious'],
      wakes: ['damage', 'shake'],
    },
  },
  torpor: {
    cost: 600 * GP,
    kind: 'ingested',
    difficulty: 15,
    poisoned: { lasts: { dice: '4d6', unit: 'hour' }, halvesSpeed: true },
  },
  'truth-serum': {
    cost: 150 * GP,
    kind: 'ingested',
    difficulty: 11,
    poisoned: { lasts: hours(1) },
  },
  'wyvern-poison': {
    cost: 1200 * GP,
    kind: 'injury',
    difficulty: 14,
    damage: '7d6',
    half: true,
  },
} satisfies Record<string, Dose>;

export type PoisonId = keyof typeof DOSES;

/**
 * The poisons of the SRD, with the price of a dose in copper pieces, for the
 * `poisonTraits`, `expose` and `coat` of `@fdw-dnd5/combat`. That who drank a
 * truth serum does not lie is up to the game.
 */
export const POISONS = Object.fromEntries(
  Object.entries(DOSES).map(([id, dose]) => [id, { id, ...dose }]),
) as Readonly<Record<PoisonId, Poison & { cost: number }>>;

export const POISON_NAMES: Readonly<Record<PoisonId, Name>> = {
  'basic-poison': { en: 'Basic Poison', fr: 'Poison simple' },
  'assassins-blood': { en: "Assassin's Blood", fr: "Sang d'assassin" },
  'burnt-othur-fumes': { en: 'Burnt Othur Fumes', fr: "Vapeurs d'othur" },
  'crawler-mucus': { en: 'Crawler Mucus', fr: 'Mucus de rampant' },
  'essence-of-ether': { en: 'Essence of Ether', fr: "Essence d'éther" },
  malice: { en: 'Malice', fr: 'Malice' },
  'midnight-tears': { en: 'Midnight Tears', fr: 'Larmes de minuit' },
  'oil-of-taggit': { en: 'Oil of Taggit', fr: 'Huile de taggit' },
  'pale-tincture': { en: 'Pale Tincture', fr: 'Teinture pâle' },
  'purple-worm-poison': {
    en: 'Purple Worm Poison',
    fr: 'Poison de ver pourpre',
  },
  'serpent-venom': { en: 'Serpent Venom', fr: 'Venin de serpent' },
  'spiders-sting': { en: "Spider's Sting", fr: "Piqûre d'araignée" },
  torpor: { en: 'Torpor', fr: 'Torpeur' },
  'truth-serum': { en: 'Truth Serum', fr: 'Sérum de vérité' },
  'wyvern-poison': { en: 'Wyvern Poison', fr: 'Poison de vouivre' },
};
