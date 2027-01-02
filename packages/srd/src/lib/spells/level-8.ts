import { findCombatant, nextRoundOf, type CombatTest } from '@fdw-dnd5/combat';
import { d20Order } from '@fdw-dnd5/core';
import type { SpellDeeds } from '@fdw-dnd5/magic';
import { after } from '@fdw-kit/pipeline';
import {
  GP,
  HOUR,
  MINUTE,
  THING,
  TEN_MINUTES,
  bearerOf,
  days,
  dominates,
  hasResisted,
  hours,
  onTests,
  resist,
  saves,
  unlessResisted,
  type Entries,
} from './shared.js';

const MILE = 5280;
/** How many of its turns a great wave lasts. */
const WAVES = [5, 4, 3, 2, 1];

/** What a great wave does to who it carries. */
const wave = (dice: string): SpellDeeds => ({
  save: {
    ability: 'strength',
    mode: ({ creature }) => (creature.size === 'gargantuan' ? 'success' : null),
  },
  damage: [{ dice, type: 'bludgeoning' }],
});

/** The spells of level 8 of the SRD, by id. */
export const LEVEL_8 = {
  'animal-shapes': {
    level: 8,
    school: 'transmutation',
    classes: ['druid'],
    range: 30,
    components: { verbal: true, somatic: true },
    duration: hours(24),
    targets: { count: Infinity, seen: true },
    // The game gives the forms, and their temporary hit points.
    effect: { modifiers: { denies: ['cast'] } },
    undone: { by: 'bearer', cost: 'bonusAction' },
  },
  'antimagic-field': {
    level: 8,
    school: 'abjuration',
    classes: ['cleric', 'wizard'],
    range: 'self',
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: HOUR,
    undispellable: true,
    area: { shape: 'emanation', size: 10 },
    lasting: {
      on: [],
      quells: true,
      anchors: 'both',
      self: true,
      inside: { modifiers: { quells: true, denies: ['cast', 'magic'] } },
    },
  },
  'antipathy-sympathy': {
    level: 8,
    school: 'enchantment',
    classes: ['bard', 'druid', 'wizard'],
    time: HOUR,
    range: 60,
    components: { verbal: true, somatic: true, material: {} },
    duration: days(10),
    area: { shape: 'sphere', size: 120 },
    save: { ability: 'wisdom' },
    options: {
      antipathy: { effect: { conditions: ['frightened'] } },
      sympathy: { effect: { conditions: ['charmed'] } },
    },
    resisted: { lasts: MINUTE },
    immune: unlessResisted('antipathy-sympathy'),
    lasting: {
      on: ['appear', 'enter'],
      portable: true,
      typed: true,
      spares: true,
    },
    // At the end of its turn, far from there: the game says so.
    undone: { save: 'wisdom', by: 'bearer', cost: null },
  },
  befuddlement: {
    level: 8,
    school: 'enchantment',
    classes: ['bard', 'druid', 'warlock', 'wizard'],
    range: 150,
    components: { verbal: true, somatic: true, material: {} },
    duration: 'dispelled',
    undispellable: true,
    targets: { seen: true },
    save: { ability: 'intelligence', half: true },
    damage: [{ dice: '10d12', type: 'psychic' }],
    effect: { modifiers: { denies: ['cast', 'magic'] } },
    // Every 30 days.
    undone: { save: 'intelligence', by: 'bearer', cost: null },
  },
  clone: {
    level: 8,
    school: 'necromancy',
    classes: ['wizard'],
    time: HOUR,
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      // Only the diamond, 1,000 GP, is consumed.
      material: { cost: 3000 * GP, consumed: true },
    },
    targets: THING,
  },
  'control-weather': {
    level: 8,
    school: 'transmutation',
    classes: ['cleric', 'druid', 'wizard'],
    time: TEN_MINUTES,
    range: 'self',
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: hours(8),
    effect: {},
  },
  demiplane: {
    level: 8,
    school: 'conjuration',
    classes: ['sorcerer', 'warlock', 'wizard'],
    range: 60,
    components: { somatic: true },
    duration: HOUR,
    targets: THING,
  },
  'dominate-monster': {
    level: 8,
    school: 'enchantment',
    classes: ['bard', 'sorcerer', 'warlock', 'wizard'],
    range: 60,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: HOUR,
    targets: { seen: true },
    save: { ability: 'wisdom' },
    effect: { conditions: ['charmed'] },
    from: { 9: { duration: hours(8) } },
    definition: dominates,
  },
  earthquake: {
    level: 8,
    school: 'transmutation',
    classes: ['cleric', 'druid', 'sorcerer'],
    range: 500,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    // Those on the ground.
    area: { shape: 'cylinder', size: 100, height: 5 },
    save: { ability: 'dexterity' },
    prone: true,
    distracts: true,
    lasting: { on: ['appear', 'source-end'], terrain: { difficult: true } },
  },
  glibness: {
    level: 8,
    school: 'enchantment',
    classes: ['bard', 'warlock'],
    range: 'self',
    components: { verbal: true },
    duration: HOUR,
    effect: {},
    definition: {
      onTest: {
        order: after(d20Order.roll),
        apply: (ctx) => {
          const { kind, ability } = ctx.value;
          if (kind !== 'check' || ability !== 'charisma') return;
          ctx.update((draft) => {
            draft.rolls = draft.rolls.map((roll) => Math.max(15, roll));
          });
        },
      },
    },
  },
  'holy-aura': {
    level: 8,
    school: 'abjuration',
    classes: ['cleric'],
    range: 'self',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 1000 * GP },
    },
    concentration: true,
    duration: MINUTE,
    area: { shape: 'emanation', size: 30 },
    lasting: { on: [], inside: {}, self: true, spares: true },
    definition: {
      onTest: onTests('advantage', ({ kind }) => kind === 'save'),
      onTargeted: onTests('disadvantage'),
      onAttacked: {
        apply: async (ctx, effect, combat) => {
          const test = ctx.value.pending.test as CombatTest;
          const { creature: id, result, weapon, melee } = test;
          const isMelee = melee === true || weapon?.ranged === false;
          const { type = 'humanoid' } = findCombatant(ctx.value, id).creature;
          const isUnholy = type === 'fiend' || type === 'undead';
          if (!result?.success || !isMelee || !isUnholy) return;
          if (await saves(ctx, effect, combat, id, 'constitution')) return;
          combat.apply(ctx, id, {
            id: 'holy-aura:blinded',
            source: effect.source,
            level: effect.level,
            conditions: ['blinded'],
            until: { id, round: nextRoundOf(ctx.value, id), phase: 'end' },
          });
        },
      },
    },
  },
  'incendiary-cloud': {
    level: 8,
    school: 'conjuration',
    classes: ['druid', 'sorcerer', 'wizard'],
    range: 150,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: MINUTE,
    area: { shape: 'sphere', size: 20 },
    save: { ability: 'dexterity', half: true },
    damage: [{ dice: '10d8', type: 'fire' }],
    lasting: {
      on: ['appear', 'enter', 'end'],
      limit: 'turn',
      terrain: { obscured: 'heavily' },
      drifts: 10,
    },
  },
  maze: {
    level: 8,
    school: 'conjuration',
    classes: ['wizard'],
    range: 60,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: TEN_MINUTES,
    targets: { seen: true },
    effect: { modifiers: { away: 'alone' } },
    undone: { skill: 'investigation', by: 'bearer', difficulty: 20 },
  },
  'mind-blank': {
    level: 8,
    school: 'abjuration',
    classes: ['bard', 'wizard'],
    range: 'touch',
    components: { verbal: true, somatic: true },
    duration: hours(24),
    effect: { modifiers: { immune: ['psychic'], wards: ['charmed'] } },
  },
  'power-word-stun': {
    level: 8,
    school: 'enchantment',
    classes: ['bard', 'sorcerer', 'warlock', 'wizard'],
    range: 60,
    components: { verbal: true },
    undispellable: true,
    targets: { seen: true },
    facing: ({ hitPoints }) => ({
      effect:
        hitPoints.current <= 150
          ? { conditions: ['stunned'], lasts: 'dispelled' }
          : // Not stunned: nothing to resist later.
            {
              modifiers: { stops: true },
              data: { resisted: true },
              lasts: { turn: 'start' },
            },
    }),
    definition: {
      onTurnEnd: {
        apply: async (ctx, effect, combat) => {
          if (hasResisted(effect)) return;
          await resist(ctx, effect, combat, bearerOf(ctx), 'constitution');
        },
      },
    },
  },
  sunburst: {
    level: 8,
    school: 'evocation',
    classes: ['cleric', 'druid', 'sorcerer', 'wizard'],
    range: 150,
    components: { verbal: true, somatic: true, material: {} },
    // The flash, which puts out any magical darkness.
    duration: { turn: 'this' },
    undispellable: true,
    area: { shape: 'sphere', size: 60 },
    save: { ability: 'constitution', half: true, repeat: 'end' },
    damage: [{ dice: '12d6', type: 'radiant' }],
    effect: { conditions: ['blinded'], lasts: MINUTE },
    lasting: { on: ['appear'], light: 'bright', dispels: 9 },
  },
  tsunami: {
    level: 8,
    school: 'conjuration',
    classes: ['druid'],
    time: MINUTE,
    range: MILE,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: { amount: WAVES.length + 1, unit: 'round' },
    area: { shape: 'line', size: 300, width: 50, height: 300 },
    save: { ability: 'strength', half: true },
    damage: [{ dice: '6d10', type: 'bludgeoning' }],
    lasting: {
      on: ['appear'],
      drifts: 50,
      carries: true,
      sinks: 50,
      rounds: [...WAVES.map((count) => wave(`${count}d10`)), {}],
    },
  },
} satisfies Entries;
