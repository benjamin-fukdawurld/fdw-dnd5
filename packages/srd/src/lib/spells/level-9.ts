import {
  COMBAT_EFFECTS,
  WITHERED,
  endEffect,
  valueOf,
  type Casting,
} from '@fdw-dnd5/combat';
import type { Lasting, SpellDeeds } from '@fdw-dnd5/magic';
import { rollDice } from '@fdw-tgk/dice';
import { fadingOf, layersOf } from './prismatic.js';
import {
  GP,
  HOUR,
  MINUTE,
  RESISTED,
  RESTORED,
  TEN_MINUTES,
  THING,
  bearerOf,
  hours,
  onTests,
  resist,
  torment,
  unlessResisted,
  type Entries,
} from './shared.js';

const MILE = 5280;

/** As much as any creature lacks. */
const ALL = Infinity;

/** Kept where nobody can reach it. */
const LOCKED: SpellDeeds = { effect: { modifiers: { away: 'alone' } } };

/** What a prismatic wall is, straight or round. */
const PRISM: Lasting = {
  on: ['enter'],
  terrain: { opaque: true },
  sheds: { bright: 100, dim: 100 },
  spares: true,
  vacant: true,
  steady: true,
  layers: layersOf('prismatic-wall'),
  near: {
    feet: 20,
    deeds: {
      save: {
        ability: 'constitution',
        // Only those who see it.
        mode: ({ effects }) =>
          effects.some(({ conditions }) => conditions.includes('blinded'))
            ? 'success'
            : null,
      },
      effect: {
        as: 'prismatic-wall:near',
        conditions: ['blinded'],
        lasts: MINUTE,
      },
    },
  },
};

/** What is granted to those around, when it is no other spell. */
const granted = (deeds: SpellDeeds = {}): SpellDeeds => ({
  ...deeds,
  // The stress of it.
  onCaster: { endsOn: ['long-rest'], lasts: 'dispelled' },
});

const many = (count: number, deeds: SpellDeeds): SpellDeeds =>
  granted({ range: Infinity, targets: { count, seen: true }, ...deeds });

/** The spells of level 9 of the SRD, by id. */
export const LEVEL_9 = {
  'astral-projection': {
    level: 9,
    school: 'necromancy',
    classes: ['cleric', 'warlock', 'wizard'],
    time: HOUR,
    range: 10,
    components: {
      verbal: true,
      somatic: true,
      // For each of its targets.
      material: { cost: 1100 * GP, consumed: true },
    },
    duration: 'dispelled',
    targets: THING,
  },
  foresight: {
    level: 9,
    school: 'divination',
    classes: ['bard', 'druid', 'warlock', 'wizard'],
    time: MINUTE,
    range: 'touch',
    components: { verbal: true, somatic: true, material: {} },
    duration: hours(8),
    once: true,
    effect: {},
    definition: {
      onTest: onTests('advantage'),
      onTargeted: onTests('disadvantage'),
    },
  },
  gate: {
    level: 9,
    school: 'conjuration',
    classes: ['cleric', 'sorcerer', 'warlock', 'wizard'],
    range: 60,
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 5000 * GP },
    },
    concentration: true,
    duration: MINUTE,
    targets: THING,
  },
  imprisonment: {
    level: 9,
    school: 'abjuration',
    classes: ['warlock', 'wizard'],
    time: MINUTE,
    range: 30,
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 5000 * GP },
    },
    duration: 'dispelled',
    undispellable: 9,
    targets: { seen: true },
    save: { ability: 'wisdom' },
    options: {
      burial: LOCKED,
      chaining: {
        effect: { conditions: ['restrained'], modifiers: { stops: true } },
      },
      'hedged-prison': LOCKED,
      'minimus-containment': LOCKED,
      slumber: { effect: { conditions: ['unconscious'] } },
    },
    resisted: { lasts: hours(24) },
    immune: unlessResisted('imprisonment'),
  },
  'mass-heal': {
    level: 9,
    school: 'abjuration',
    classes: ['cleric'],
    range: 60,
    components: { verbal: true, somatic: true },
    targets: { count: Infinity, seen: true },
    restores: 700,
    cures: ['blinded', 'deafened', 'poisoned'],
  },
  'meteor-swarm': {
    level: 9,
    school: 'evocation',
    classes: ['sorcerer', 'wizard'],
    range: MILE,
    components: { verbal: true, somatic: true },
    area: { shape: 'sphere', size: 40, count: 4 },
    save: { ability: 'dexterity', half: true },
    damage: [
      { dice: '20d6', type: 'fire' },
      { dice: '20d6', type: 'bludgeoning' },
    ],
  },
  'power-word-heal': {
    level: 9,
    school: 'enchantment',
    classes: ['bard', 'cleric'],
    range: 60,
    components: { verbal: true },
    targets: { seen: true },
    restores: ALL,
    cures: ['charmed', 'frightened', 'paralyzed', 'poisoned', 'stunned'],
    raises: true,
  },
  'power-word-kill': {
    level: 9,
    school: 'enchantment',
    classes: ['bard', 'sorcerer', 'warlock', 'wizard'],
    range: 60,
    components: { verbal: true },
    targets: { seen: true },
    facing: ({ hitPoints }) =>
      hitPoints.current <= 100
        ? { kills: true }
        : { damage: [{ dice: '12d12', type: 'psychic' }] },
  },
  'prismatic-wall': {
    level: 9,
    school: 'abjuration',
    classes: ['bard', 'wizard'],
    range: 60,
    components: { verbal: true, somatic: true },
    duration: TEN_MINUTES,
    undispellable: true,
    options: {
      wall: { area: { shape: 'line', size: 90, height: 30 } },
      globe: { area: { shape: 'ring', size: 15, height: 30 } },
    },
    immune: ({ creature }, { caster }) => creature.id === caster,
    lasting: PRISM,
    definitions: fadingOf('prismatic-wall'),
  },
  shapechange: {
    level: 9,
    school: 'transmutation',
    classes: ['druid', 'wizard'],
    range: 'self',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 1500 * GP },
    },
    concentration: true,
    duration: HOUR,
    // The game gives the form, and its temporary hit points.
    effect: {},
    again: { cost: 'action' },
  },
  'storm-of-vengeance': {
    level: 9,
    school: 'conjuration',
    classes: ['druid'],
    range: MILE,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: MINUTE,
    area: { shape: 'cylinder', size: 300 },
    save: { ability: 'constitution' },
    damage: [{ dice: '2d6', type: 'thunder' }],
    effect: { as: 'storm-of-vengeance:deafened', conditions: ['deafened'] },
    lasting: {
      on: ['appear'],
      rounds: [
        { damage: [{ dice: '4d6', type: 'acid' }] },
        {
          strikes: 6,
          save: { ability: 'dexterity', half: true },
          damage: [{ dice: '10d6', type: 'lightning' }],
        },
        { damage: [{ dice: '2d6', type: 'bludgeoning' }] },
        {
          damage: [{ dice: '1d6', type: 'cold' }],
          terrain: { difficult: true, obscured: 'heavily' },
          inside: { modifiers: { denies: ['shoot'] } },
        },
      ],
    },
  },
  'time-stop': {
    level: 9,
    school: 'transmutation',
    classes: ['sorcerer', 'wizard'],
    range: 'self',
    components: { verbal: true },
    // At most: it ends with the last of its turns.
    duration: MINUTE,
    undispellable: true,
    effect: { endsOn: ['affects'] },
    definition: {
      onTurnStart: {
        // Nobody else moves.
        apply: (ctx, { source }, combat) => {
          const { current, round } = ctx.value.turn;
          const id = current as string;
          combat.apply(ctx, id, {
            id: COMBAT_EFFECTS.disengaged,
            source,
            until: { id, round, phase: 'end' },
          });
        },
      },
      onTurnEnd: {
        apply: (ctx, effect, combat) => {
          const { id, source, data } = effect;
          const left = Number(
            data['left'] ?? rollDice('1d4+1', combat.roller).total,
          );
          const bearer = bearerOf(ctx);
          if (left === 0) {
            combat.change(ctx, bearer, (value) => endEffect(value, id, source));
            return;
          }
          combat.playAgain(ctx);
          combat.apply(ctx, bearer, {
            ...effect,
            data: { ...data, left: left - 1 },
          });
        },
      },
    },
  },
  'true-polymorph': {
    level: 9,
    school: 'transmutation',
    classes: ['bard', 'warlock', 'wizard'],
    range: 30,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: HOUR,
    // The game gives the form, and its temporary hit points.
    options: {
      'into-creature': {
        targets: { seen: true },
        save: { ability: 'wisdom' },
        effect: { modifiers: { mute: true, denies: ['cast'] } },
      },
      'into-object': {
        targets: { seen: true },
        save: { ability: 'wisdom' },
        effect: {
          conditions: ['incapacitated'],
          modifiers: { stops: true, mute: true },
        },
      },
      'from-object': { targets: THING },
    },
  },
  'true-resurrection': {
    level: 9,
    school: 'necromancy',
    classes: ['cleric', 'druid'],
    time: HOUR,
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 25_000 * GP, consumed: true },
    },
    revives: 'all',
    cures: ['poisoned'],
    lifts: true,
    ends: ['cackle-fever', 'sewer-plague', 'sight-rot'],
  },
  weird: {
    level: 9,
    school: 'illusion',
    classes: ['warlock', 'wizard'],
    range: 120,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: MINUTE,
    area: { shape: 'sphere', size: 30, chosen: Infinity },
    save: { ability: 'wisdom', half: true },
    damage: [{ dice: '10d10', type: 'psychic' }],
    effect: { conditions: ['frightened'] },
    definition: {
      onTurnEnd: {
        apply: async (ctx, effect, combat) => {
          const id = bearerOf(ctx);
          if (await resist(ctx, effect, combat, id, 'wisdom')) return;
          const dice = { count: 5, faces: 10 };
          await torment(ctx, effect, combat, dice, 'psychic');
        },
      },
    },
  },
  wish: {
    level: 9,
    school: 'conjuration',
    classes: ['sorcerer', 'wizard'],
    range: 'self',
    components: { verbal: true },
    duration: 'dispelled',
    undispellable: true,
    options: {
      // Another spell, which the helper `wish` has take effect.
      duplicate: {},
      creation: granted(),
      health: many(21, {
        restores: ALL,
        cures: ['charmed', 'petrified'],
        lifts: true,
        refreshes: 1,
        ends: [WITHERED, ...RESTORED],
      }),
      ...Object.fromEntries(
        RESISTED.map((type) => [
          `resistance-${type}`,
          many(10, {
            effect: {
              as: `wish:${type}`,
              modifiers: { resists: [type] },
              lasts: 'dispelled',
            },
          }),
        ]),
      ),
      immunity: many(10, {
        effect: { as: 'wish:immunity', lasts: hours(8) },
      }),
      learning: granted(),
      reroll: granted(),
      reshape: granted(),
    },
    definition: {
      onEvent: {
        cast: async (ctx, { id }, combat, target) => {
          const { spell, level } = ctx.value.pending.casting as Casting;
          // The stress comes from that one.
          if (spell === id || level === 0) return;
          const request = {
            target,
            attacker: null,
            spell: { id, level, hit: false },
            certain: true,
            parts: [{ dice: `${level}d10`, type: 'necrotic' as const }],
          };
          valueOf(ctx, await combat.damage(ctx, request));
        },
      },
    },
  },
} satisfies Entries;
