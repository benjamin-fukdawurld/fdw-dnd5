import { sizeGap, type CreatureType } from '@fdw-dnd5/character';
import {
  damageOrder,
  endEffect,
  findCombatant,
  formOf,
  valueOf,
  type CombatTest,
} from '@fdw-dnd5/combat';
import type { DamageType } from '@fdw-dnd5/core';
import { ask, type Modifiers } from '@fdw-dnd5/effects';
import { after } from '@fdw-kit/pipeline';
import { rollDice } from '@fdw-tgk/dice';
import {
  GP,
  HOUR,
  MINUTE,
  TEN_MINUTES,
  THING,
  addDice,
  damageTaken,
  dominates,
  grownBy,
  hours,
  isOver,
  onTests,
  resist,
  torment,
  type Entries,
} from './shared.js';

const BEAST: readonly CreatureType[] = ['beast'];
const ELEMENTS: readonly DamageType[] = ['acid', 'cold', 'fire', 'lightning'];

/** What a d10 has a confused creature do in its turn; free from 9. */
function behaviorOf(roll: number): Modifiers {
  if (roll === 1) return { denies: ['action'] };
  if (roll <= 6) return { stops: true, denies: ['action'] };
  // One attack, on a creature at random.
  if (roll <= 8) return { stops: true, oneAttack: true, denies: ['cast'] };
  return {};
}

/** The spells of level 4 of the SRD, by id. */
export const LEVEL_4 = {
  'arcane-eye': {
    level: 4,
    school: 'divination',
    classes: ['wizard'],
    range: 30,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: HOUR,
    targets: THING,
  },
  'aura-of-life': {
    level: 4,
    school: 'abjuration',
    classes: ['cleric', 'paladin'],
    range: 'self',
    components: { verbal: true },
    concentration: true,
    duration: TEN_MINUTES,
    area: { shape: 'emanation', size: 30 },
    lasting: {
      on: [],
      inside: { modifiers: { resists: ['necrotic'] } },
      self: true,
      spares: true,
    },
    definition: {
      onTurnStart: {
        apply: async (ctx, { id }, combat) => {
          const target = ctx.value.turn.current as string;
          const { dead, hitPoints } = findCombatant(ctx.value, target);
          if (dead || hitPoints.current > 0) return;
          const bonuses = [{ label: id, value: 1 }];
          valueOf(ctx, await combat.heal(ctx, { target, bonuses }));
        },
      },
    },
  },
  banishment: {
    level: 4,
    school: 'abjuration',
    classes: ['cleric', 'paladin', 'sorcerer', 'warlock', 'wizard'],
    range: 30,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    targets: { more: 1, seen: true },
    save: { ability: 'charisma' },
    effect: { conditions: ['incapacitated'], modifiers: { away: 'alone' } },
  },
  'black-tentacles': {
    level: 4,
    school: 'conjuration',
    classes: ['wizard'],
    range: 90,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    area: { shape: 'square', size: 20 },
    save: { ability: 'strength' },
    damage: [{ dice: '3d6', type: 'bludgeoning' }],
    effect: { conditions: ['restrained'] },
    lasting: {
      on: ['appear', 'enter', 'end'],
      limit: 'turn',
      terrain: { difficult: true },
    },
    undone: { skill: 'athletics', by: 'bearer' },
  },
  blight: {
    level: 4,
    school: 'necromancy',
    classes: ['druid', 'sorcerer', 'warlock', 'wizard'],
    range: 30,
    components: { verbal: true, somatic: true },
    targets: { seen: true },
    save: {
      ability: 'constitution',
      half: true,
      mode: ({ creature }) => (creature.type === 'plant' ? 'failure' : null),
    },
    damage: [{ dice: '8d8', more: '1d8', type: 'necrotic' }],
  },
  'charm-monster': {
    level: 4,
    school: 'enchantment',
    classes: ['bard', 'druid', 'sorcerer', 'warlock', 'wizard'],
    range: 30,
    components: { verbal: true, somatic: true },
    duration: HOUR,
    targets: { more: 1, seen: true },
    save: { ability: 'wisdom' },
    effect: { conditions: ['charmed'], endsOn: ['takes-damage'] },
  },
  compulsion: {
    level: 4,
    school: 'enchantment',
    classes: ['bard'],
    range: 30,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: MINUTE,
    targets: { count: Infinity, seen: true },
    save: { ability: 'wisdom' },
    effect: { conditions: ['charmed'] },
    // The direction is up to the game; the save follows the walk.
    again: {
      cost: 'bonusAction',
      same: true,
      save: undefined,
      effect: { conditions: ['charmed'], data: { driven: true } },
    },
    definition: {
      onTurnEnd: {
        apply: async (ctx, effect, combat) => {
          if (effect.data['driven'] !== true) return;
          const id = ctx.value.turn.current as string;
          if (await resist(ctx, effect, combat, id, 'wisdom')) return;
          const data = { ...effect.data, driven: false };
          combat.apply(ctx, id, { ...effect, data });
        },
      },
    },
  },
  confusion: {
    level: 4,
    school: 'enchantment',
    classes: ['bard', 'druid', 'sorcerer', 'wizard'],
    range: 90,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    area: { shape: 'sphere', size: 10, more: 5 },
    save: { ability: 'wisdom', repeat: 'end' },
    effect: { modifiers: { denies: ['bonusAction', 'reaction'] } },
    definition: {
      onTurnStart: {
        apply: (ctx, effect, combat) => {
          const { total: roll } = rollDice('1d10', combat.roller);
          const { denies = [], ...behavior } = behaviorOf(roll);
          combat.apply(ctx, ctx.value.turn.current as string, {
            ...effect,
            modifiers: {
              ...behavior,
              denies: ['bonusAction', 'reaction', ...denies],
            },
            // For the game: where it wanders, from 1, the north, to 4, the west.
            data: {
              ...effect.data,
              roll,
              direction:
                roll === 1 ? rollDice('1d4', combat.roller).total : null,
            },
          });
        },
      },
    },
  },
  'conjure-minor-elementals': {
    level: 4,
    school: 'conjuration',
    classes: ['druid', 'wizard'],
    range: 'self',
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: TEN_MINUTES,
    area: { shape: 'emanation', size: 15 },
    onCaster: {},
    lasting: { on: [], inside: {}, spares: true, terrain: { difficult: true } },
    definition: {
      onDamageDealt: {
        apply: async (ctx, effect, combat) => {
          const { strike, spell, bearers } = ctx.value;
          const { id, source } = effect;
          const isInside = bearers.target.effects.some(
            (one) => one.id === id && one.source === source,
          );
          if (
            bearers.attacker?.id !== source ||
            !isInside ||
            !(strike || spell?.hit)
          ) {
            return;
          }
          const options = [...ELEMENTS];
          const question = { source: id, options, min: 1, max: 1 };
          const chosen = await ask(
            combat.decide,
            'choice',
            { creature: source, ...question },
            ctx.signal,
          );
          const [type] = (chosen ?? options) as DamageType[];
          addDice(ctx, id, `${2 + grownBy(effect)}d8`, type);
        },
      },
    },
  },
  'conjure-woodland-beings': {
    level: 4,
    school: 'conjuration',
    classes: ['druid', 'ranger'],
    range: 'self',
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: TEN_MINUTES,
    area: { shape: 'emanation', size: 10 },
    save: { ability: 'wisdom', half: true },
    damage: [{ dice: '5d8', more: '1d8', type: 'force' }],
    lasting: { on: ['enter', 'end'], limit: 'turn', spares: true },
  },
  'control-water': {
    level: 4,
    school: 'transmutation',
    classes: ['cleric', 'druid', 'wizard'],
    range: 300,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: TEN_MINUTES,
    targets: THING,
    options: { flood: {}, part: {}, redirect: {}, whirlpool: {} },
    again: { cost: 'action' },
  },
  'death-ward': {
    level: 4,
    school: 'abjuration',
    classes: ['cleric', 'paladin'],
    range: 'touch',
    components: { verbal: true, somatic: true },
    duration: hours(8),
    // Also against what would kill without any damage.
    effect: { modifiers: { outlives: true } },
    definition: {
      onDamageTaken: {
        order: after(damageOrder.resolve),
        apply: (ctx) => {
          ctx.update((draft) => {
            draft.survives = 'always';
          });
        },
      },
      onHurt: {
        apply: (ctx, { id, source }, combat) => {
          const { target, hitPoints, result } = damageTaken(ctx);
          const { current, temporary } = hitPoints;
          if (current === 0) return;
          const { total } = result as NonNullable<typeof result>;
          if (total < temporary + current) return;
          combat.change(ctx, target, (value) => endEffect(value, id, source));
        },
      },
    },
  },
  'dimension-door': {
    level: 4,
    school: 'conjuration',
    classes: ['bard', 'sorcerer', 'warlock', 'wizard'],
    range: 500,
    components: { verbal: true },
    targets: THING,
    teleports: {
      feet: 500,
      blind: true,
      along: 1,
      mishap: [{ dice: '4d6', type: 'force' }],
    },
  },
  divination: {
    level: 4,
    school: 'divination',
    classes: ['cleric', 'druid', 'wizard'],
    ritual: true,
    range: 'self',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 25 * GP, consumed: true },
    },
  },
  'dominate-beast': {
    level: 4,
    school: 'enchantment',
    classes: ['druid', 'ranger', 'sorcerer'],
    range: 60,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: MINUTE,
    targets: { seen: true, types: BEAST },
    save: { ability: 'wisdom' },
    effect: { conditions: ['charmed'] },
    from: {
      5: { duration: TEN_MINUTES },
      6: { duration: HOUR },
      7: { duration: hours(8) },
    },
    definition: dominates,
  },
  fabricate: {
    level: 4,
    school: 'transmutation',
    classes: ['wizard'],
    time: TEN_MINUTES,
    range: 120,
    components: { verbal: true, somatic: true },
    targets: THING,
  },
  'faithful-hound': {
    level: 4,
    school: 'conjuration',
    classes: ['wizard'],
    range: 30,
    components: { verbal: true, somatic: true, material: {} },
    duration: hours(8),
    targets: THING,
    onCaster: {},
    // Its bite, at the start of the turns of the caster.
    again: {
      cost: null,
      by: 'bearer',
      range: 300,
      targets: {},
      save: { ability: 'dexterity' },
      damage: [{ dice: '4d8', type: 'force' }],
    },
  },
  'fire-shield': {
    level: 4,
    school: 'evocation',
    classes: ['druid', 'sorcerer', 'wizard'],
    range: 'self',
    components: { verbal: true, somatic: true, material: {} },
    duration: TEN_MINUTES,
    options: {
      warm: {
        effect: {
          modifiers: {
            resists: ['cold'],
            sheds: { bright: 10, dim: 10 },
          },
          data: { type: 'fire' },
        },
      },
      chill: {
        effect: {
          modifiers: {
            resists: ['fire'],
            sheds: { bright: 10, dim: 10 },
          },
          data: { type: 'cold' },
        },
      },
    },
    definition: {
      onAttacked: {
        apply: async (ctx, { id, level = 0, data }, combat) => {
          const { result, target, weapon, melee, creature } = ctx.value.pending
            .test as CombatTest;
          const isMelee = weapon ? !weapon.ranged : melee === true;
          const isClose = target !== null && target.distance <= 5;
          if (!result?.success || !isMelee || !isClose) return;
          const request = {
            target: creature,
            attacker: target?.id,
            spell: { id, level, hit: false },
            parts: [{ dice: '2d8', type: data['type'] as DamageType }],
          };
          valueOf(ctx, await combat.damage(ctx, request));
        },
      },
    },
  },
  'freedom-of-movement': {
    level: 4,
    school: 'abjuration',
    classes: ['bard', 'cleric', 'druid', 'ranger'],
    range: 'touch',
    components: { verbal: true, somatic: true, material: {} },
    duration: HOUR,
    targets: { more: 1 },
    // It gets out of what is not magical with `Combat.slip`.
    effect: { modifiers: { unhindered: true, speeds: { swim: 'walk' } } },
  },
  'giant-insect': {
    level: 4,
    school: 'conjuration',
    classes: ['druid'],
    range: 60,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: TEN_MINUTES,
    targets: THING,
  },
  'greater-invisibility': {
    level: 4,
    school: 'illusion',
    classes: ['bard', 'sorcerer', 'wizard'],
    range: 'touch',
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: MINUTE,
    effect: { conditions: ['invisible'] },
  },
  'guardian-of-faith': {
    level: 4,
    school: 'conjuration',
    classes: ['cleric'],
    range: 30,
    components: { verbal: true },
    duration: hours(8),
    // The guardian, and what is within 10 feet of it.
    area: { shape: 'square', size: 30 },
    save: { ability: 'dexterity', half: true },
    damage: [{ dice: '20', type: 'radiant' }],
    lasting: {
      on: ['enter', 'start'],
      limit: 'turn',
      spares: true,
      worth: 60,
    },
  },
  'hallucinatory-terrain': {
    level: 4,
    school: 'illusion',
    classes: ['bard', 'druid', 'warlock', 'wizard'],
    time: TEN_MINUTES,
    range: 300,
    components: { verbal: true, somatic: true, material: {} },
    duration: hours(24),
    targets: THING,
  },
  'ice-storm': {
    level: 4,
    school: 'evocation',
    classes: ['druid', 'sorcerer', 'wizard'],
    range: 300,
    components: { verbal: true, somatic: true, material: {} },
    // That of the hailstones on the ground.
    duration: { turn: 'end' },
    area: { shape: 'cylinder', size: 20, height: 40 },
    save: { ability: 'dexterity', half: true },
    damage: [
      { dice: '2d10', more: '1d10', type: 'bludgeoning' },
      { dice: '4d6', type: 'cold' },
    ],
    lasting: { on: ['appear'], terrain: { difficult: true } },
  },
  'locate-creature': {
    level: 4,
    school: 'divination',
    classes: ['bard', 'cleric', 'druid', 'paladin', 'ranger', 'wizard'],
    range: 'self',
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: HOUR,
    effect: {},
  },
  'phantasmal-killer': {
    level: 4,
    school: 'illusion',
    classes: ['bard', 'wizard'],
    range: 120,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: MINUTE,
    targets: { seen: true },
    save: { ability: 'wisdom', half: true },
    damage: [{ dice: '4d10', more: '1d10', type: 'psychic' }],
    effect: {},
    definition: {
      onTest: onTests('disadvantage', ({ kind }) => kind !== 'save'),
      onTurnEnd: {
        apply: async (ctx, effect, combat) => {
          const id = ctx.value.turn.current as string;
          if (await resist(ctx, effect, combat, id, 'wisdom')) return;
          const dice = { count: 4 + grownBy(effect), faces: 10 };
          await torment(ctx, effect, combat, dice, 'psychic');
        },
      },
    },
  },
  polymorph: {
    level: 4,
    school: 'transmutation',
    classes: ['bard', 'druid', 'sorcerer', 'wizard'],
    range: 60,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: HOUR,
    targets: { seen: true },
    save: { ability: 'wisdom' },
    // The game gives the form, and its temporary hit points.
    effect: { modifiers: { mute: true, denies: ['cast'] } },
    definition: {
      onHurt: {
        apply: (ctx, { id, source }, combat) => {
          const { target } = damageTaken(ctx);
          if (findCombatant(ctx.value, target).hitPoints.temporary > 0) return;
          combat.change(ctx, target, (value) => endEffect(value, id, source));
        },
      },
    },
  },
  'private-sanctum': {
    level: 4,
    school: 'abjuration',
    classes: ['wizard'],
    time: TEN_MINUTES,
    range: 120,
    components: { verbal: true, somatic: true, material: {} },
    duration: hours(24),
    targets: THING,
  },
  'resilient-sphere': {
    level: 4,
    school: 'abjuration',
    classes: ['wizard'],
    range: 30,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    save: { ability: 'dexterity' },
    immune: (target) => sizeGap(formOf(target), { size: 'large' }) > 0,
    effect: { modifiers: { away: 'alone', halvesSpeed: true } },
  },
  'secret-chest': {
    level: 4,
    school: 'conjuration',
    classes: ['wizard'],
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 5050 * GP },
    },
    duration: 'dispelled',
    once: true,
    targets: THING,
  },
  'stone-shape': {
    level: 4,
    school: 'transmutation',
    classes: ['cleric', 'druid', 'wizard'],
    range: 'touch',
    components: { verbal: true, somatic: true, material: {} },
    targets: THING,
  },
  stoneskin: {
    level: 4,
    school: 'transmutation',
    classes: ['druid', 'ranger', 'sorcerer', 'wizard'],
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 100 * GP, consumed: true },
    },
    concentration: true,
    duration: HOUR,
    effect: {
      modifiers: { resists: ['bludgeoning', 'piercing', 'slashing'] },
    },
  },
  'vitriolic-sphere': {
    level: 4,
    school: 'evocation',
    classes: ['sorcerer', 'wizard'],
    range: 150,
    components: { verbal: true, somatic: true, material: {} },
    // That of the acid that burns.
    duration: { turn: 'end', of: 'target' },
    area: { shape: 'sphere', size: 20 },
    save: { ability: 'dexterity', half: true },
    damage: [{ dice: '10d4', more: '2d4', type: 'acid' }],
    effect: {},
    definition: {
      onTurnEnd: {
        apply: async (ctx, effect, combat) => {
          // Not in the turn when the caster burns itself.
          if (!isOver(ctx.value, effect)) return;
          await torment(ctx, effect, combat, { count: 5, faces: 4 }, 'acid');
        },
      },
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
    options: {
      straight: { area: { shape: 'line', size: 60, height: 20 } },
      ring: { area: { shape: 'ring', size: 10, height: 20 } },
    },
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
} satisfies Entries;
