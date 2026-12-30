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
  counterspell: {
    level: 3,
    school: 'abjuration',
    classes: ['sorcerer', 'warlock', 'wizard'],
    time: 'reaction',
    trigger: { on: 'casting' },
    range: 60,
    components: { somatic: true },
    targets: { seen: true },
    save: { ability: 'constitution' },
    counters: true,
  },
  'cure-wounds': {
    level: 1,
    school: 'abjuration',
    classes: ['bard', 'cleric', 'druid', 'paladin', 'ranger'],
    range: 'touch',
    components: { verbal: true, somatic: true },
    healing: { dice: '2d8', more: '2d8', ability: true },
  },
  darkness: {
    level: 2,
    school: 'evocation',
    classes: ['sorcerer', 'warlock', 'wizard'],
    range: 60,
    components: { verbal: true, material: {} },
    concentration: true,
    duration: TEN_MINUTES,
    area: { shape: 'sphere', size: 15 },
    lasting: { on: [], dark: true, dispels: 2 },
  },
  daylight: {
    level: 3,
    school: 'evocation',
    classes: ['cleric', 'druid', 'paladin', 'ranger', 'sorcerer'],
    range: 60,
    components: { verbal: true, somatic: true },
    duration: HOUR,
    area: { shape: 'sphere', size: 60 },
    lasting: { on: [], light: 'bright', glow: 60, dispels: 3 },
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
  'dispel-magic': {
    level: 3,
    school: 'abjuration',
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
    range: 120,
    components: { verbal: true, somatic: true },
    dispels: true,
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
  'fog-cloud': {
    level: 1,
    school: 'conjuration',
    classes: ['druid', 'ranger', 'sorcerer', 'wizard'],
    range: 120,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: HOUR,
    area: { shape: 'sphere', size: 20, more: 20 },
    lasting: { on: [], terrain: { obscured: 'heavily' } },
  },
  grease: {
    level: 1,
    school: 'conjuration',
    classes: ['sorcerer', 'wizard'],
    range: 60,
    components: { verbal: true, somatic: true, material: {} },
    duration: MINUTE,
    area: { shape: 'square', size: 10 },
    save: { ability: 'dexterity' },
    prone: true,
    lasting: {
      on: ['appear', 'enter', 'end'],
      terrain: { difficult: true },
    },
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
  'hellish-rebuke': {
    level: 1,
    school: 'evocation',
    classes: ['warlock'],
    time: 'reaction',
    trigger: { on: 'hurt' },
    range: 60,
    components: { verbal: true, somatic: true },
    targets: { seen: true },
    save: { ability: 'dexterity', half: true },
    damage: [{ dice: '2d10', more: '1d10', type: 'fire' }],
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
  moonbeam: {
    level: 2,
    school: 'evocation',
    classes: ['druid'],
    range: 120,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    area: { shape: 'cylinder', size: 5, height: 40 },
    save: { ability: 'constitution', half: true },
    damage: [{ dice: '2d10', more: '1d10', type: 'radiant' }],
    lasting: {
      on: ['appear', 'enter', 'end'],
      limit: 'turn',
      light: 'dim',
      moves: { cost: 'action', feet: 60 },
    },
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
  shield: {
    level: 1,
    school: 'abjuration',
    classes: ['sorcerer', 'wizard'],
    time: 'reaction',
    trigger: { on: 'hit', spells: ['magic-missile'] },
    range: 'self',
    components: { verbal: true, somatic: true },
    duration: { turn: 'start' },
    effect: { modifiers: { armorClass: 5 } },
    definition: {
      onDamageTaken: {
        apply: (ctx) => {
          const { spell, parts } = ctx.value;
          if (spell?.id !== 'magic-missile') return;
          ctx.update((draft) => {
            draft.defenses.immunities = parts.map(({ type }) => type);
          });
        },
      },
    },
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
  'spirit-guardians': {
    level: 3,
    school: 'conjuration',
    classes: ['cleric'],
    range: 'self',
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: TEN_MINUTES,
    area: { shape: 'emanation', size: 15 },
    save: { ability: 'wisdom', half: true },
    damage: [{ dice: '3d8', more: '1d8', type: 'radiant' }],
    lasting: {
      on: ['enter', 'end'],
      limit: 'turn',
      inside: { modifiers: { halvesSpeed: true } },
      spares: true,
    },
  },
  'wall-of-fire': {
    level: 4,
    school: 'evocation',
    classes: ['druid', 'sorcerer', 'wizard'],
    range: 120,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    area: { shape: 'line', size: 60, height: 20 },
    save: { ability: 'dexterity', half: true },
    damage: [{ dice: '5d8', more: '1d8', type: 'fire' }],
    lasting: {
      on: ['appear', 'enter', 'end'],
      limit: 'entry',
      unavoidable: true,
      terrain: { opaque: true },
      beside: 10,
    },
  },
} satisfies Record<string, Omit<Spell, 'id'>>;

export type SpellId = keyof typeof ENTRIES;

/**
 * Some spells of the SRD, one at least for each thing that a spell may do, for
 * the `Magic` of `@fdw-dnd5/magic`, or its `MapMagic` for those that last on a
 * map. What detect magic senses is up to the game, and so is what a fireball
 * sets on fire, the wind that blows a fog away, and the spirit guardians of an
 * evil cleric, which are necrotic.
 */
export const SPELLS = Object.fromEntries(
  Object.entries<Omit<Spell, 'id'>>(ENTRIES).map(([id, spell]) => [
    id,
    { id, ...spell },
  ]),
) as Readonly<Record<SpellId, Spell>>;

export const SPELL_NAMES: Readonly<Record<SpellId, Name>> = {
  bless: { en: 'Bless', fr: 'Bénédiction' },
  counterspell: { en: 'Counterspell', fr: 'Contresort' },
  'cure-wounds': { en: 'Cure Wounds', fr: 'Soin des blessures' },
  darkness: { en: 'Darkness', fr: 'Ténèbres' },
  daylight: { en: 'Daylight', fr: 'Lumière du jour' },
  'detect-magic': { en: 'Detect Magic', fr: 'Détection de la magie' },
  'dispel-magic': { en: 'Dispel Magic', fr: 'Dissipation de la magie' },
  'eldritch-blast': { en: 'Eldritch Blast', fr: 'Décharge occulte' },
  'false-life': { en: 'False Life', fr: 'Simulacre de vie' },
  'fire-bolt': { en: 'Fire Bolt', fr: 'Trait de feu' },
  fireball: { en: 'Fireball', fr: 'Boule de feu' },
  'fog-cloud': { en: 'Fog Cloud', fr: 'Nappe de brouillard' },
  grease: { en: 'Grease', fr: 'Graisse' },
  'guiding-bolt': { en: 'Guiding Bolt', fr: 'Éclair traçant' },
  'healing-word': { en: 'Healing Word', fr: 'Mot de guérison' },
  'hellish-rebuke': { en: 'Hellish Rebuke', fr: 'Représailles infernales' },
  'hold-person': { en: 'Hold Person', fr: 'Immobilisation de personne' },
  invisibility: { en: 'Invisibility', fr: 'Invisibilité' },
  'magic-missile': { en: 'Magic Missile', fr: 'Projectile magique' },
  moonbeam: { en: 'Moonbeam', fr: 'Rayon de lune' },
  'sacred-flame': { en: 'Sacred Flame', fr: 'Flamme sacrée' },
  shield: { en: 'Shield', fr: 'Bouclier' },
  'shield-of-faith': { en: 'Shield of Faith', fr: 'Bouclier de la foi' },
  'spirit-guardians': { en: 'Spirit Guardians', fr: 'Esprits gardiens' },
  'wall-of-fire': { en: 'Wall of Fire', fr: 'Mur de feu' },
};
