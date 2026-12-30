import type { Spell } from '@fdw-dnd5/magic';
import { rollDice } from '@fdw-tgk/dice';
import type { Name } from './lib/types.js';

const GP = 100;
const MINUTE = { amount: 1, unit: 'minute' } as const;
const TEN_MINUTES = { amount: 10, unit: 'minute' } as const;
const HOUR = { amount: 1, unit: 'hour' } as const;

const ENTRIES = {
  bless: {
    level: 1,
    school: 'enchantment',
    classes: ['cleric', 'paladin'],
    range: 30,
    components: { verbal: true, somatic: true, material: { cost: 5 * GP } },
    concentration: true,
    duration: MINUTE,
    targets: { count: 3, more: 1 },
    effect: {},
    definition: {
      onTest: {
        apply: (ctx, { id }, { roller }) => {
          if (ctx.value.kind === 'check') return;
          const { total } = rollDice('1d4', roller);
          ctx.update((draft) => {
            draft.bonuses.push({ label: id, value: total });
          });
        },
      },
    },
  },
  'cure-wounds': {
    level: 1,
    school: 'abjuration',
    classes: ['bard', 'cleric', 'druid', 'paladin', 'ranger'],
    range: 'touch',
    components: { verbal: true, somatic: true },
    healing: { dice: '2d8', more: '2d8', ability: true },
  },
  'detect-magic': {
    level: 1,
    school: 'divination',
    classes: [
      'bard',
      'cleric',
      'druid',
      'paladin',
      'ranger',
      'sorcerer',
      'warlock',
      'wizard',
    ],
    ritual: true,
    range: 'self',
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: TEN_MINUTES,
    effect: {},
  },
  'eldritch-blast': {
    level: 0,
    school: 'evocation',
    classes: ['warlock'],
    range: 120,
    components: { verbal: true, somatic: true },
    targets: { more: 1, repeat: true },
    attack: 'ranged',
    damage: [{ dice: '1d10', type: 'force' }],
  },
  'false-life': {
    level: 1,
    school: 'necromancy',
    classes: ['sorcerer', 'wizard'],
    range: 'self',
    components: { verbal: true, somatic: true, material: {} },
    temporary: { dice: '2d4+4', more: '5' },
  },
  'fire-bolt': {
    level: 0,
    school: 'evocation',
    classes: ['sorcerer', 'wizard'],
    range: 120,
    components: { verbal: true, somatic: true },
    attack: 'ranged',
    damage: [{ dice: '1d10', more: '1d10', type: 'fire' }],
  },
  fireball: {
    level: 3,
    school: 'evocation',
    classes: ['sorcerer', 'wizard'],
    range: 150,
    components: { verbal: true, somatic: true, material: {} },
    area: { shape: 'sphere', size: 20 },
    save: { ability: 'dexterity', half: true },
    damage: [{ dice: '8d6', more: '1d6', type: 'fire' }],
  },
  'guiding-bolt': {
    level: 1,
    school: 'evocation',
    classes: ['cleric'],
    range: 120,
    components: { verbal: true, somatic: true },
    duration: { turn: 'end' },
    attack: 'ranged',
    damage: [{ dice: '4d6', more: '1d6', type: 'radiant' }],
    effect: { endsOn: ['targeted'] },
    definition: {
      onTargeted: {
        apply: (ctx, { id }) => {
          ctx.update((draft) => {
            draft.advantage.push(id);
          });
        },
      },
    },
  },
  'healing-word': {
    level: 1,
    school: 'abjuration',
    classes: ['bard', 'cleric', 'druid'],
    time: 'bonusAction',
    range: 60,
    components: { verbal: true },
    targets: { seen: true },
    healing: { dice: '2d4', more: '2d4', ability: true },
  },
  'hold-person': {
    level: 2,
    school: 'enchantment',
    classes: ['bard', 'cleric', 'druid', 'sorcerer', 'warlock', 'wizard'],
    range: 60,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    targets: { more: 1, seen: true, types: ['humanoid'] },
    save: { ability: 'wisdom', repeat: 'end' },
    effect: { conditions: ['paralyzed'] },
  },
  invisibility: {
    level: 2,
    school: 'illusion',
    classes: ['bard', 'sorcerer', 'warlock', 'wizard'],
    range: 'touch',
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: HOUR,
    targets: { more: 1 },
    effect: {
      conditions: ['invisible'],
      endsOn: ['attacks', 'casts', 'deals-damage'],
    },
  },
  'magic-missile': {
    level: 1,
    school: 'evocation',
    classes: ['sorcerer', 'wizard'],
    range: 120,
    components: { verbal: true, somatic: true },
    targets: { count: 3, more: 1, repeat: true, seen: true },
    damage: [{ dice: '1d4+1', type: 'force' }],
  },
  'sacred-flame': {
    level: 0,
    school: 'evocation',
    classes: ['cleric'],
    range: 60,
    components: { verbal: true, somatic: true },
    targets: { seen: true },
    save: { ability: 'dexterity', ignoresCover: true },
    damage: [{ dice: '1d8', more: '1d8', type: 'radiant' }],
  },
  'shield-of-faith': {
    level: 1,
    school: 'abjuration',
    classes: ['cleric', 'paladin'],
    time: 'bonusAction',
    range: 60,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: TEN_MINUTES,
    effect: { modifiers: { armorClass: 2 } },
  },
} satisfies Record<string, Omit<Spell, 'id'>>;

export type SpellId = keyof typeof ENTRIES;

/**
 * Some spells of the SRD, one at least for each thing that a spell may do, for
 * the `Magic` of `@fdw-dnd5/magic`. What detect magic senses is up to the game,
 * and so is what a fireball sets on fire.
 */
export const SPELLS = Object.fromEntries(
  Object.entries<Omit<Spell, 'id'>>(ENTRIES).map(([id, spell]) => [
    id,
    { id, ...spell },
  ]),
) as Readonly<Record<SpellId, Spell>>;

export const SPELL_NAMES: Readonly<Record<SpellId, Name>> = {
  bless: { en: 'Bless', fr: 'Bénédiction' },
  'cure-wounds': { en: 'Cure Wounds', fr: 'Soin des blessures' },
  'detect-magic': { en: 'Detect Magic', fr: 'Détection de la magie' },
  'eldritch-blast': { en: 'Eldritch Blast', fr: 'Décharge occulte' },
  'false-life': { en: 'False Life', fr: 'Simulacre de vie' },
  'fire-bolt': { en: 'Fire Bolt', fr: 'Trait de feu' },
  fireball: { en: 'Fireball', fr: 'Boule de feu' },
  'guiding-bolt': { en: 'Guiding Bolt', fr: 'Éclair traçant' },
  'healing-word': { en: 'Healing Word', fr: 'Mot de guérison' },
  'hold-person': { en: 'Hold Person', fr: 'Immobilisation de personne' },
  invisibility: { en: 'Invisibility', fr: 'Invisibilité' },
  'magic-missile': { en: 'Magic Missile', fr: 'Projectile magique' },
  'sacred-flame': { en: 'Sacred Flame', fr: 'Flamme sacrée' },
  'shield-of-faith': { en: 'Shield of Faith', fr: 'Bouclier de la foi' },
};
