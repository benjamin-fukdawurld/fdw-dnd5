import { endEffect, type Combat, type CombatState } from '@fdw-dnd5/combat';
import type { ActiveEffect, Duration } from '@fdw-dnd5/effects';
import type { SpellDeeds } from '@fdw-dnd5/magic';
import {
  GP,
  HOUR,
  MINUTE,
  TEN_MINUTES,
  THING,
  hours,
  onTests,
  untilThree,
  type Entries,
} from './shared.js';

const days = (amount: number): Duration => ({ amount, unit: 'day' });
const DAY = days(1);

/** Whether an effect is only that of who resisted. */
const hasResisted = ({ data }: ActiveEffect) => data['resisted'] === true;

/** From where who panics is safe, once it no longer sees the caster. */
const SAFE = 60;

function isSafe(
  state: Readonly<CombatState>,
  combat: Combat,
  id: string,
  source: string,
): boolean {
  return (
    (combat.distance(state, id, source) ?? 0) >= SAFE &&
    combat.sees(state, id, source) === false
  );
}

const forbidden = (type: 'radiant' | 'necrotic'): SpellDeeds => ({
  damage: [{ dice: '5d10', type }],
});

/** The spells of level 6 of the SRD, by id. */
export const LEVEL_6 = {
  'blade-barrier': {
    level: 6,
    school: 'evocation',
    classes: ['cleric'],
    range: 90,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: TEN_MINUTES,
    options: {
      straight: { area: { shape: 'line', size: 100, height: 20 } },
      ring: { area: { shape: 'ring', size: 30, height: 20 } },
    },
    // The blades are all around, and hide none of themselves.
    save: { ability: 'dexterity', half: true, ignoresCover: true },
    damage: [{ dice: '6d10', type: 'force' }],
    lasting: {
      on: ['appear', 'enter', 'end'],
      limit: 'turn',
      terrain: { cover: 'three-quarters', difficult: true },
    },
  },
  'chain-lightning': {
    level: 6,
    school: 'evocation',
    classes: ['sorcerer', 'wizard'],
    range: 150,
    components: { verbal: true, somatic: true, material: {} },
    // The bolt, and those that leap from its target.
    targets: { count: 4, more: 1, within: 30, seen: true },
    save: { ability: 'dexterity', half: true },
    damage: [{ dice: '10d8', type: 'lightning' }],
  },
  'circle-of-death': {
    level: 6,
    school: 'necromancy',
    classes: ['sorcerer', 'warlock', 'wizard'],
    range: 150,
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 500 * GP },
    },
    area: { shape: 'sphere', size: 60 },
    save: { ability: 'constitution', half: true },
    damage: [{ dice: '8d8', more: '2d8', type: 'necrotic' }],
  },
  'conjure-fey': {
    level: 6,
    school: 'conjuration',
    classes: ['druid'],
    range: 60,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: TEN_MINUTES,
    endures: true,
    attack: 'melee',
    damage: [{ dice: '3d12', more: '1d12', type: 'psychic', ability: true }],
    effect: { conditions: ['frightened'], lasts: { turn: 'start' } },
    again: { cost: 'bonusAction' },
  },
  contingency: {
    level: 6,
    school: 'abjuration',
    classes: ['wizard'],
    time: TEN_MINUTES,
    range: 'self',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 1500 * GP },
    },
    duration: days(10),
    once: true,
    effect: {},
  },
  'create-undead': {
    level: 6,
    school: 'necromancy',
    classes: ['cleric', 'warlock', 'wizard'],
    time: MINUTE,
    range: 10,
    components: {
      verbal: true,
      somatic: true,
      // For each corpse.
      material: { cost: 150 * GP },
    },
    targets: THING,
  },
  disintegrate: {
    level: 6,
    school: 'transmutation',
    classes: ['sorcerer', 'wizard'],
    range: 60,
    components: { verbal: true, somatic: true, material: {} },
    targets: { seen: true },
    save: { ability: 'dexterity' },
    damage: [{ dice: '10d6+40', more: '3d6', type: 'force' }],
    slays: true,
    breaks: ['wall-of-force'],
  },
  eyebite: {
    level: 6,
    school: 'necromancy',
    classes: ['bard', 'sorcerer', 'warlock', 'wizard'],
    range: 'self',
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: MINUTE,
    endures: true,
    targets: { seen: true },
    save: { ability: 'wisdom' },
    // The look of the caster goes farther than its magic.
    options: {
      asleep: {
        range: 60,
        effect: { conditions: ['unconscious'], endsOn: ['takes-damage'] },
      },
      panicked: { range: 60, effect: { conditions: ['frightened'] } },
      sickened: { range: 60, effect: { conditions: ['poisoned'] } },
    },
    // Whoever has resisted is no longer looked at.
    resisted: { lasts: MINUTE },
    immune: ({ effects }, { caster }) =>
      effects.some(
        (effect) =>
          effect.id === 'eyebite' &&
          effect.source === caster &&
          hasResisted(effect),
      ),
    again: { cost: 'action' },
    undone: { by: 'anyone', option: 'asleep' },
    definition: {
      onTurnEnd: {
        apply: (ctx, effect, combat) => {
          const { id, source, data } = effect;
          if (data['option'] !== 'panicked' || hasResisted(effect)) return;
          const bearer = ctx.value.turn.current as string;
          if (!isSafe(ctx.value, combat, bearer, source as string)) return;
          combat.change(ctx, bearer, (value) => endEffect(value, id, source));
        },
      },
    },
  },
  'find-the-path': {
    level: 6,
    school: 'divination',
    classes: ['bard', 'cleric', 'druid'],
    time: MINUTE,
    range: 'self',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 100 * GP },
    },
    concentration: true,
    duration: DAY,
    effect: {},
  },
  'flesh-to-stone': {
    level: 6,
    school: 'transmutation',
    classes: ['druid', 'sorcerer', 'wizard'],
    range: 60,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    targets: { seen: true },
    save: {
      ability: 'constitution',
      mode: ({ creature }) =>
        creature.type === 'construct' ? 'success' : null,
    },
    effect: { conditions: ['restrained'] },
    resisted: { modifiers: { stops: true } },
    definition: {
      onTurnEnd: untilThree('constitution', { conditions: ['petrified'] }),
    },
  },
  forbiddance: {
    level: 6,
    school: 'abjuration',
    classes: ['cleric'],
    time: TEN_MINUTES,
    ritual: true,
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 1000 * GP },
    },
    duration: DAY,
    area: { shape: 'square', size: 200 },
    options: {
      radiant: forbidden('radiant'),
      necrotic: forbidden('necrotic'),
    },
    lasting: {
      on: ['enter', 'end'],
      limit: 'turn',
      typed: true,
      spares: true,
      anchors: 'in',
    },
  },
  'freezing-sphere': {
    level: 6,
    school: 'evocation',
    classes: ['sorcerer', 'wizard'],
    range: 300,
    components: { verbal: true, somatic: true, material: {} },
    area: { shape: 'sphere', size: 60 },
    save: { ability: 'constitution', half: true },
    damage: [{ dice: '10d6', more: '1d6', type: 'cold' }],
  },
  'globe-of-invulnerability': {
    level: 6,
    school: 'abjuration',
    classes: ['sorcerer', 'wizard'],
    range: 'self',
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    area: { shape: 'emanation', size: 10, fixed: true },
    lasting: { on: [], shields: 5 },
  },
  'guards-and-wards': {
    level: 6,
    school: 'abjuration',
    classes: ['bard', 'wizard'],
    time: HOUR,
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 10 * GP },
    },
    duration: hours(24),
    undispellable: true,
    targets: THING,
  },
  harm: {
    level: 6,
    school: 'necromancy',
    classes: ['cleric'],
    range: 60,
    components: { verbal: true, somatic: true },
    targets: { seen: true },
    save: { ability: 'constitution', half: true },
    damage: [{ dice: '14d6', type: 'necrotic' }],
    withers: true,
  },
  heal: {
    level: 6,
    school: 'abjuration',
    classes: ['cleric', 'druid'],
    range: 60,
    components: { verbal: true, somatic: true },
    targets: { seen: true },
    healing: { dice: '70', more: '10' },
    cures: ['blinded', 'deafened', 'poisoned'],
  },
  'heroes-feast': {
    level: 6,
    school: 'conjuration',
    classes: ['bard', 'cleric', 'druid'],
    time: TEN_MINUTES,
    range: 'self',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 1000 * GP, consumed: true },
    },
    // That of its benefits, an hour later.
    duration: hours(24),
    undispellable: true,
    // Those around the table.
    from: { 6: { range: 10, targets: { count: 12 } } },
    effect: {
      modifiers: { resists: ['poison'], wards: ['frightened', 'poisoned'] },
    },
    bolsters: { dice: '2d10' },
  },
  'instant-summons': {
    level: 6,
    school: 'conjuration',
    classes: ['wizard'],
    time: MINUTE,
    ritual: true,
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 1000 * GP },
    },
    duration: 'dispelled',
    targets: THING,
  },
  'irresistible-dance': {
    level: 6,
    school: 'enchantment',
    classes: ['bard', 'wizard'],
    range: 30,
    components: { verbal: true },
    concentration: true,
    duration: MINUTE,
    targets: { seen: true },
    save: { ability: 'wisdom' },
    // It dances in place with all its movement.
    effect: { conditions: ['charmed'], modifiers: { stops: true } },
    resisted: {
      modifiers: { stops: true },
      lasts: { turn: 'end', of: 'target' },
    },
    undone: { save: 'wisdom', by: 'bearer' },
    definition: {
      onTest: onTests(
        'disadvantage',
        ({ kind, ability }, effect) =>
          !hasResisted(effect) &&
          (kind === 'attack' || (kind === 'save' && ability === 'dexterity')),
      ),
      onTargeted: onTests('advantage', (_, effect) => !hasResisted(effect)),
    },
  },
  'magic-jar': {
    level: 6,
    school: 'necromancy',
    classes: ['wizard'],
    time: MINUTE,
    range: 'self',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 500 * GP },
    },
    duration: 'dispelled',
    effect: {},
  },
  'mass-suggestion': {
    level: 6,
    school: 'enchantment',
    classes: ['bard', 'sorcerer', 'wizard'],
    range: 60,
    components: { verbal: true, material: {} },
    duration: hours(24),
    targets: { count: 12, seen: true },
    save: { ability: 'wisdom' },
    effect: { conditions: ['charmed'], endsOn: ['takes-damage'] },
    from: {
      7: { duration: days(10) },
      8: { duration: days(30) },
      9: { duration: days(366) },
    },
  },
  'move-earth': {
    level: 6,
    school: 'transmutation',
    classes: ['druid', 'sorcerer', 'wizard'],
    range: 120,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: hours(2),
    targets: THING,
  },
  'planar-ally': {
    level: 6,
    school: 'conjuration',
    classes: ['cleric'],
    time: TEN_MINUTES,
    range: 60,
    components: { verbal: true, somatic: true },
    targets: THING,
  },
  'programmed-illusion': {
    level: 6,
    school: 'illusion',
    classes: ['bard', 'wizard'],
    range: 120,
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 25 * GP },
    },
    duration: 'dispelled',
    targets: THING,
  },
  sunbeam: {
    level: 6,
    school: 'evocation',
    classes: ['cleric', 'druid', 'sorcerer', 'wizard'],
    range: 'self',
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    endures: true,
    area: { shape: 'line', size: 60 },
    save: { ability: 'constitution', half: true },
    damage: [{ dice: '6d8', type: 'radiant' }],
    effect: { conditions: ['blinded'], lasts: { turn: 'start' } },
    onCaster: { modifiers: { sheds: { bright: 30, dim: 30 } } },
    again: { cost: 'action' },
  },
  'transport-via-plants': {
    level: 6,
    school: 'conjuration',
    classes: ['druid'],
    range: 10,
    components: { verbal: true, somatic: true },
    duration: MINUTE,
    targets: THING,
  },
  'true-seeing': {
    level: 6,
    school: 'divination',
    classes: ['bard', 'cleric', 'sorcerer', 'warlock', 'wizard'],
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 25 * GP, consumed: true },
    },
    duration: HOUR,
    effect: { modifiers: { senses: { truesight: 120 } } },
  },
  'wall-of-ice': {
    level: 6,
    school: 'evocation',
    classes: ['wizard'],
    range: 120,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: TEN_MINUTES,
    options: {
      flat: { area: { shape: 'line', size: 100, height: 10 } },
      dome: { area: { shape: 'ring', size: 10, height: 10 } },
    },
    save: { ability: 'dexterity', half: true },
    damage: [{ dice: '10d6', more: '2d6', type: 'cold' }],
    lasting: { on: ['appear'], terrain: { solid: true } },
  },
  'wall-of-thorns': {
    level: 6,
    school: 'conjuration',
    classes: ['druid'],
    range: 120,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: TEN_MINUTES,
    options: {
      straight: { area: { shape: 'line', size: 60, height: 10 } },
      ring: { area: { shape: 'ring', size: 10, height: 20 } },
    },
    save: { ability: 'dexterity', half: true },
    damage: [{ dice: '7d8', more: '1d8', type: 'piercing' }],
    lasting: {
      on: ['appear', 'enter', 'end'],
      limit: 'turn',
      damage: [{ dice: '7d8', more: '1d8', type: 'slashing' }],
      terrain: { opaque: true, difficult: 3 },
    },
  },
  'wind-walk': {
    level: 6,
    school: 'transmutation',
    classes: ['druid'],
    time: MINUTE,
    range: 30,
    components: { verbal: true, somatic: true, material: {} },
    duration: hours(8),
    targets: { count: 11 },
    effect: {
      modifiers: {
        onlySpeeds: { fly: 300 },
        hovers: true,
        resists: ['bludgeoning', 'piercing', 'slashing'],
        wards: ['prone'],
        denies: ['attack', 'cast'],
      },
    },
  },
  'word-of-recall': {
    level: 6,
    school: 'conjuration',
    classes: ['cleric'],
    range: 5,
    components: { verbal: true },
    targets: THING,
  },
} satisfies Entries;
