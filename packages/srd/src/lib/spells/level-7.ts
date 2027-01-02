import type { CreatureType } from '@fdw-dnd5/character';
import type { Ability } from '@fdw-dnd5/core';
import { currentSpeed, findCombatant, valueOf } from '@fdw-dnd5/combat';
import type { Condition } from '@fdw-dnd5/effects';
import { isIncapacitated } from '@fdw-dnd5/effects';
import type { Spell, SpellDeeds } from '@fdw-dnd5/magic';
import { fadingOf, rollRays } from './prismatic.js';
import {
  CIRCLED,
  DAY,
  GP,
  HOUR,
  MINUTE,
  ORDEAL,
  TEN_MINUTES,
  THING,
  bearerOf,
  days,
  hours,
  onTests,
  type Entries,
} from './shared.js';

/** Those that a divine word sends back where they come from. */
const BANISHED: readonly CreatureType[] = CIRCLED.filter(
  (type) => type !== 'undead',
);

/** What a divine word does, by the hit points that are left. */
const dooms: [number, SpellDeeds][] = [
  [20, { kills: true }],
  [
    30,
    {
      effect: { conditions: ['blinded', 'deafened', 'stunned'], lasts: HOUR },
    },
  ],
  [40, { effect: { conditions: ['blinded', 'deafened'], lasts: TEN_MINUTES } }],
  [50, { effect: { conditions: ['deafened'], lasts: MINUTE } }],
];

const facesWord: Spell['facing'] = ({ creature, hitPoints }) => {
  const doom = dooms.find(([most]) => hitPoints.current <= most)?.[1] ?? null;
  const isSentBack = BANISHED.includes(creature.type ?? 'humanoid');
  // Away for longer than any of its conditions.
  return isSentBack && !doom?.kills
    ? { effect: { modifiers: { away: 'alone' }, lasts: hours(24) } }
    : doom;
};

/** What a glyph leaves on those who do not resist. */
const sign = (
  ability: Ability,
  conditions: Condition[],
  lasts = MINUTE,
): SpellDeeds => ({
  save: { ability },
  effect: { conditions, lasts },
});

/** The spells of level 7 of the SRD, by id. */
export const LEVEL_7 = {
  'arcane-sword': {
    level: 7,
    school: 'evocation',
    classes: ['bard', 'wizard'],
    range: 90,
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 250 * GP },
    },
    concentration: true,
    duration: MINUTE,
    attack: 'melee',
    damage: [{ dice: '4d12', type: 'force', ability: true }],
    again: { cost: 'bonusAction' },
  },
  'conjure-celestial': {
    level: 7,
    school: 'conjuration',
    classes: ['cleric'],
    range: 90,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: TEN_MINUTES,
    area: { shape: 'cylinder', size: 10, height: 40 },
    save: { ability: 'dexterity', half: true },
    damage: [{ dice: '6d12', more: '1d12', type: 'radiant' }],
    favors: { healing: { dice: '4d12', more: '1d12', ability: true } },
    lasting: {
      on: ['appear', 'enter', 'end'],
      limit: 'turn',
      light: 'bright',
      moves: { cost: null, feet: 30 },
    },
  },
  'delayed-blast-fireball': {
    level: 7,
    school: 'evocation',
    classes: ['sorcerer', 'wizard'],
    range: 150,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    area: { shape: 'sphere', size: 20 },
    save: { ability: 'dexterity', half: true },
    damage: [{ dice: '12d6', more: '1d6', type: 'fire' }],
    lasting: { on: [], bursts: '1d6' },
  },
  'divine-word': {
    level: 7,
    school: 'evocation',
    classes: ['cleric'],
    time: 'bonusAction',
    range: 30,
    components: { verbal: true },
    undispellable: true,
    targets: { count: Infinity },
    save: { ability: 'charisma' },
    facing: facesWord,
  },
  etherealness: {
    level: 7,
    school: 'conjuration',
    classes: ['bard', 'cleric', 'sorcerer', 'warlock', 'wizard'],
    range: 'self',
    components: { verbal: true, somatic: true },
    duration: hours(8),
    from: {
      8: { range: 10, targets: { count: 3 } },
      9: { range: 10, targets: { count: 6 } },
    },
    effect: {
      modifiers: { away: true, hovers: true, speeds: { fly: 'walk' } },
    },
  },
  'finger-of-death': {
    level: 7,
    school: 'necromancy',
    classes: ['sorcerer', 'warlock', 'wizard'],
    range: 60,
    components: { verbal: true, somatic: true },
    targets: { seen: true },
    save: { ability: 'constitution', half: true },
    damage: [{ dice: '7d8+30', type: 'necrotic' }],
  },
  'fire-storm': {
    level: 7,
    school: 'evocation',
    classes: ['cleric', 'druid', 'sorcerer'],
    range: 150,
    components: { verbal: true, somatic: true },
    area: { shape: 'cube', size: 10, count: 10, joined: true, centered: true },
    save: { ability: 'dexterity', half: true },
    damage: [{ dice: '7d10', type: 'fire' }],
  },
  forcecage: {
    level: 7,
    school: 'evocation',
    classes: ['bard', 'warlock', 'wizard'],
    range: 100,
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 1500 * GP, consumed: true },
    },
    concentration: true,
    duration: HOUR,
    undispellable: true,
    options: {
      cage: {
        area: { shape: 'cube', size: 20, centered: true },
        lasting: { on: [], closed: 'cage', escape: 'charisma' },
      },
      box: {
        area: { shape: 'cube', size: 10, centered: true },
        lasting: { on: [], closed: 'box', escape: 'charisma' },
      },
    },
  },
  'magnificent-mansion': {
    level: 7,
    school: 'conjuration',
    classes: ['bard', 'wizard'],
    time: MINUTE,
    range: 300,
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 15 * GP },
    },
    duration: hours(24),
    targets: THING,
  },
  'mirage-arcane': {
    level: 7,
    school: 'illusion',
    classes: ['bard', 'druid', 'wizard'],
    time: TEN_MINUTES,
    // As far as the caster sees.
    range: Infinity,
    components: { verbal: true, somatic: true },
    duration: days(10),
    targets: THING,
  },
  'plane-shift': {
    level: 7,
    school: 'conjuration',
    classes: ['cleric', 'druid', 'sorcerer', 'warlock', 'wizard'],
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 250 * GP },
    },
    targets: THING,
  },
  'prismatic-spray': {
    level: 7,
    school: 'evocation',
    classes: ['bard', 'sorcerer', 'wizard'],
    range: 'self',
    components: { verbal: true, somatic: true },
    undispellable: true,
    area: { shape: 'cone', size: 60 },
    save: { ability: 'dexterity', half: true },
    facing: (_target, _casting, roller) => rollRays('prismatic-spray', roller),
    definitions: fadingOf('prismatic-spray'),
  },
  'project-image': {
    level: 7,
    school: 'illusion',
    classes: ['bard', 'wizard'],
    // 500 miles.
    range: Infinity,
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 5 * GP },
    },
    concentration: true,
    duration: DAY,
    targets: THING,
  },
  regenerate: {
    level: 7,
    school: 'transmutation',
    classes: ['bard', 'cleric', 'druid'],
    time: MINUTE,
    range: 'touch',
    components: { verbal: true, somatic: true, material: {} },
    duration: HOUR,
    healing: { dice: '4d8+15' },
    effect: {},
    definition: {
      onTurnStart: {
        apply: async (ctx, { id }, combat) => {
          const target = bearerOf(ctx);
          if (findCombatant(ctx.value, target).dead) return;
          const bonuses = [{ label: id, value: 1 }];
          valueOf(ctx, await combat.heal(ctx, { target, bonuses }));
        },
      },
    },
  },
  resurrection: {
    level: 7,
    school: 'necromancy',
    classes: ['bard', 'cleric'],
    time: HOUR,
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 1000 * GP, consumed: true },
    },
    duration: 'dispelled',
    undispellable: true,
    immune: ({ creature }) => creature.type === 'undead',
    revives: 'all',
    cures: ['poisoned'],
    ...ORDEAL,
  },
  'reverse-gravity': {
    level: 7,
    school: 'transmutation',
    classes: ['druid', 'sorcerer', 'wizard'],
    range: 100,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    area: { shape: 'cylinder', size: 50, height: 100 },
    save: { ability: 'dexterity' },
    // Whoever flies goes where it wants.
    immune: (target) =>
      !isIncapacitated(target) && currentSpeed(target, 'fly') > 0,
    lasting: {
      on: ['appear', 'enter'],
      upward: true,
      inside: { modifiers: { hovers: true } },
    },
  },
  sequester: {
    level: 7,
    school: 'transmutation',
    classes: ['wizard'],
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 5000 * GP, consumed: true },
    },
    duration: 'dispelled',
    effect: {
      conditions: ['invisible', 'unconscious'],
      endsOn: ['takes-damage'],
    },
  },
  simulacrum: {
    level: 7,
    school: 'illusion',
    classes: ['wizard'],
    time: hours(12),
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 1500 * GP, consumed: true },
    },
    duration: 'dispelled',
    once: true,
    targets: THING,
  },
  symbol: {
    level: 7,
    school: 'abjuration',
    classes: ['bard', 'cleric', 'druid', 'wizard'],
    time: MINUTE,
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 1000 * GP, consumed: true },
    },
    duration: 'dispelled',
    area: { shape: 'sphere', size: 60 },
    options: {
      death: {
        save: { ability: 'constitution', half: true },
        damage: [{ dice: '10d10', type: 'necrotic' }],
      },
      discord: sign('wisdom', []),
      fear: sign('wisdom', ['frightened']),
      pain: sign('constitution', ['incapacitated']),
      sleep: {
        save: { ability: 'wisdom' },
        effect: {
          conditions: ['unconscious'],
          endsOn: ['takes-damage'],
          lasts: TEN_MINUTES,
        },
      },
      stunning: sign('wisdom', ['stunned']),
    },
    lasting: {
      on: ['enter', 'end'],
      limit: 'turn',
      waits: { lasts: TEN_MINUTES, light: 'dim' },
    },
    undone: { by: 'anyone', option: 'sleep' },
    definition: {
      onTest: onTests(
        'disadvantage',
        ({ kind }, { data }) => data['option'] === 'discord' && kind !== 'save',
      ),
    },
  },
  teleport: {
    level: 7,
    school: 'conjuration',
    classes: ['bard', 'sorcerer', 'wizard'],
    range: 10,
    components: { verbal: true },
    // Where it leads, by the dice: `teleportAway`.
    targets: THING,
  },
} satisfies Entries;
