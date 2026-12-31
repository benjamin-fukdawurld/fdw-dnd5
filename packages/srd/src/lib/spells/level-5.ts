import { sizeGap, type CreatureType } from '@fdw-dnd5/character';
import {
  WITHERED,
  applyEffect,
  endEffect,
  formOf,
  type Combatant,
} from '@fdw-dnd5/combat';
import type { Duration } from '@fdw-dnd5/effects';
import type { Lasting, SpellDeeds } from '@fdw-dnd5/magic';
import {
  CIRCLED,
  DAMAGE_TYPES,
  GP,
  HOUR,
  MINUTE,
  TEN_MINUTES,
  THING,
  byAbility,
  dominates,
  grownBy,
  hours,
  isNew,
  onTests,
  resist,
  torment,
  untilThree,
  type Entries,
} from './shared.js';

const days = (amount: number): Duration => ({ amount, unit: 'day' });

const HUMANOID: readonly CreatureType[] = ['humanoid'];

/** The hand reaches where its caster does not. */
const FAR = 10_000;

const isHuger = (target: Combatant) =>
  sizeGap(formOf(target), { size: 'huge' }) > 0;

/** An extra effect of a hallowed area. */
const hallowed = (effect: Lasting): SpellDeeds => ({
  lasting: { on: [], typed: 'barred', spares: true, ...effect },
});

/** The spells of level 5 of the SRD, by id. */
export const LEVEL_5 = {
  'animate-objects': {
    level: 5,
    school: 'transmutation',
    classes: ['bard', 'sorcerer', 'wizard'],
    range: 120,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: MINUTE,
    targets: THING,
  },
  'antilife-shell': {
    level: 5,
    school: 'abjuration',
    classes: ['druid'],
    range: 'self',
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: HOUR,
    area: { shape: 'emanation', size: 10 },
    lasting: { on: [], bars: { but: ['construct', 'undead'] } },
  },
  'arcane-hand': {
    level: 5,
    school: 'evocation',
    classes: ['sorcerer', 'wizard'],
    range: 120,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    endures: true,
    targets: { seen: true },
    options: {
      clenched: {
        attack: 'melee',
        damage: [{ dice: '5d8', more: '2d8', type: 'force' }],
      },
      forceful: {
        save: { ability: 'strength' },
        push: { feet: 5, ability: 5 },
      },
      grasping: {
        save: { ability: 'dexterity' },
        effect: { conditions: ['grappled'], data: { reach: FAR } },
      },
      // Only who the hand holds.
      crush: {
        damage: [
          { dice: '4d6', more: '2d6', type: 'bludgeoning', ability: true },
        ],
      },
      interposing: { targets: THING },
    },
    again: { cost: 'bonusAction' },
    immune: (target, { option, caster }) => {
      if (option === 'crush') {
        return !target.effects.some(
          ({ id, source, conditions }) =>
            id === 'arcane-hand' &&
            source === caster &&
            conditions.includes('grappled'),
        );
      }
      return option !== 'clenched' && isHuger(target);
    },
  },
  awaken: {
    level: 5,
    school: 'transmutation',
    classes: ['bard', 'druid'],
    time: hours(8),
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 1000 * GP, consumed: true },
    },
    targets: THING,
  },
  cloudkill: {
    level: 5,
    school: 'conjuration',
    classes: ['sorcerer', 'wizard'],
    range: 120,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: TEN_MINUTES,
    area: { shape: 'sphere', size: 20 },
    save: { ability: 'constitution', half: true },
    damage: [{ dice: '5d8', more: '1d8', type: 'poison' }],
    lasting: {
      on: ['appear', 'enter', 'end'],
      limit: 'turn',
      terrain: { obscured: 'heavily' },
      drifts: 10,
    },
  },
  commune: {
    level: 5,
    school: 'divination',
    classes: ['cleric'],
    time: MINUTE,
    ritual: true,
    range: 'self',
    components: { verbal: true, somatic: true, material: {} },
    duration: MINUTE,
    effect: {},
  },
  'commune-with-nature': {
    level: 5,
    school: 'divination',
    classes: ['druid', 'ranger'],
    time: MINUTE,
    ritual: true,
    range: 'self',
    components: { verbal: true, somatic: true },
  },
  'cone-of-cold': {
    level: 5,
    school: 'evocation',
    classes: ['druid', 'sorcerer', 'wizard'],
    range: 'self',
    components: { verbal: true, somatic: true, material: {} },
    area: { shape: 'cone', size: 60 },
    save: { ability: 'constitution', half: true },
    damage: [{ dice: '8d8', more: '1d8', type: 'cold' }],
  },
  'conjure-elemental': {
    level: 5,
    school: 'conjuration',
    classes: ['druid', 'wizard'],
    range: 60,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: TEN_MINUTES,
    // The space of the spirit.
    area: { shape: 'square', size: 10 },
    save: { ability: 'dexterity' },
    options: {
      air: { damage: [{ dice: '8d8', more: '1d8', type: 'lightning' }] },
      earth: { damage: [{ dice: '8d8', more: '1d8', type: 'thunder' }] },
      fire: { damage: [{ dice: '8d8', more: '1d8', type: 'fire' }] },
      water: { damage: [{ dice: '8d8', more: '1d8', type: 'cold' }] },
    },
    effect: { conditions: ['restrained'] },
    lasting: {
      on: ['enter', 'start'],
      limit: 'entry',
      beside: 5,
      besideOn: 'start',
      single: true,
      spares: true,
    },
    definition: {
      onTurnStart: {
        apply: async (ctx, effect, combat) => {
          // The spirit has just caught it.
          if (isNew(ctx.value, effect)) return;
          const id = ctx.value.turn.current as string;
          if (await resist(ctx, effect, combat, id, 'dexterity')) return;
          const type = {
            ...{ air: 'lightning', earth: 'thunder' },
            ...{ fire: 'fire', water: 'cold' },
          }[effect.data['option'] as string] as 'fire';
          const dice = { count: 4 + grownBy(effect), faces: 8 };
          await torment(ctx, effect, combat, dice, type);
        },
      },
    },
  },
  'contact-other-plane': {
    level: 5,
    school: 'divination',
    classes: ['warlock', 'wizard'],
    time: MINUTE,
    ritual: true,
    range: 'self',
    components: { verbal: true },
    duration: MINUTE,
    undispellable: true,
    save: { ability: 'intelligence', difficulty: 15 },
    damage: [{ dice: '6d6', type: 'psychic' }],
    effect: {
      conditions: ['incapacitated'],
      endsOn: ['long-rest'],
      lasts: 'dispelled',
    },
  },
  contagion: {
    level: 5,
    school: 'necromancy',
    classes: ['cleric', 'druid'],
    range: 'touch',
    components: { verbal: true, somatic: true },
    duration: days(7),
    save: { ability: 'constitution' },
    damage: [{ dice: '11d8', type: 'necrotic' }],
    // The ability whose saving throws suffer.
    options: byAbility(() => ({})),
    effect: { conditions: ['poisoned'] },
    definition: {
      onTest: onTests(
        'disadvantage',
        ({ kind, ability }, { data }) =>
          kind === 'save' && ability === data['option'],
      ),
      onTurnEnd: untilThree('constitution'),
    },
  },
  creation: {
    level: 5,
    school: 'illusion',
    classes: ['sorcerer', 'wizard'],
    time: MINUTE,
    range: 30,
    components: { verbal: true, somatic: true, material: {} },
    targets: THING,
    options: {
      vegetable: { duration: hours(24) },
      stone: { duration: hours(12) },
      metal: { duration: HOUR },
      gem: { duration: TEN_MINUTES },
      adamantine: { duration: MINUTE },
    },
  },
  'dispel-evil-and-good': {
    level: 5,
    school: 'abjuration',
    classes: ['cleric', 'paladin'],
    range: 'self',
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    effect: {},
    // What it ends with.
    options: { enchantment: {}, dismissal: {} },
    again: {
      cost: 'action',
      last: true,
      concentration: undefined,
      effect: undefined,
      options: {
        enchantment: { range: 'touch', cures: ['charmed', 'frightened'] },
        dismissal: {
          range: 5,
          targets: { seen: true, types: CIRCLED },
          save: { ability: 'charisma' },
          effect: { modifiers: { away: 'alone' } },
          duration: 'dispelled',
        },
      },
    },
    definition: {
      onTargeted: onTests('disadvantage', ({ roller }) =>
        CIRCLED.includes(roller.type),
      ),
    },
  },
  'dominate-person': {
    level: 5,
    school: 'enchantment',
    classes: ['bard', 'sorcerer', 'wizard'],
    range: 60,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: MINUTE,
    targets: { seen: true, types: HUMANOID },
    save: { ability: 'wisdom' },
    effect: { conditions: ['charmed'] },
    from: {
      6: { duration: TEN_MINUTES },
      7: { duration: HOUR },
      8: { duration: hours(8) },
    },
    definition: dominates,
  },
  dream: {
    level: 5,
    school: 'illusion',
    classes: ['bard', 'warlock', 'wizard'],
    time: MINUTE,
    // Anywhere on the same plane.
    range: Infinity,
    components: { verbal: true, somatic: true, material: {} },
    duration: hours(8),
    targets: THING,
  },
  'flame-strike': {
    level: 5,
    school: 'evocation',
    classes: ['cleric'],
    range: 60,
    components: { verbal: true, somatic: true, material: {} },
    area: { shape: 'cylinder', size: 10, height: 40 },
    save: { ability: 'dexterity', half: true },
    damage: [
      { dice: '5d6', more: '1d6', type: 'fire' },
      { dice: '5d6', more: '1d6', type: 'radiant' },
    ],
  },
  geas: {
    level: 5,
    school: 'enchantment',
    classes: ['bard', 'cleric', 'druid', 'paladin', 'wizard'],
    time: MINUTE,
    range: 60,
    components: { verbal: true },
    duration: days(30),
    targets: { seen: true },
    save: { ability: 'wisdom' },
    // The game says when it disobeys.
    effect: { conditions: ['charmed'], data: { curse: true } },
    from: {
      7: { duration: days(365) },
      9: { duration: 'dispelled' },
    },
  },
  'greater-restoration': {
    level: 5,
    school: 'abjuration',
    classes: ['bard', 'cleric', 'druid', 'paladin', 'ranger'],
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 100 * GP, consumed: true },
    },
    ends: ['contact-other-plane', 'geas'],
    options: {
      exhaustion: { refreshes: 1 },
      charmed: { cures: ['charmed'] },
      petrified: { cures: ['petrified'] },
      curse: { lifts: true },
      ability: {},
      maximum: { ends: [WITHERED, 'contact-other-plane', 'geas'] },
    },
  },
  hallow: {
    level: 5,
    school: 'abjuration',
    classes: ['cleric'],
    time: hours(24),
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 1000 * GP, consumed: true },
    },
    duration: 'dispelled',
    area: { shape: 'sphere', size: 60 },
    // Those of the ward are barred; the other effect is for all but the spared.
    lasting: { on: [], typed: 'barred', spares: true },
    options: {
      courage: hallowed({ inside: { modifiers: { wards: ['frightened'] } } }),
      darkness: hallowed({ dark: true, dispels: 4 }),
      daylight: hallowed({ light: 'bright', dispels: 4 }),
      rest: {},
      interference: hallowed({ anchors: 'both' }),
      fear: hallowed({ inside: { conditions: ['frightened'] } }),
      silence: hallowed({
        inside: {
          conditions: ['deafened'],
          modifiers: { mute: true },
        },
      }),
      tongues: {},
      ...Object.fromEntries(
        DAMAGE_TYPES.flatMap((type) => [
          [
            `resistance-${type}`,
            hallowed({ inside: { modifiers: { resists: [type] } } }),
          ],
          [
            `vulnerability-${type}`,
            hallowed({ inside: { modifiers: { vulnerable: [type] } } }),
          ],
        ]),
      ),
    },
  },
  'hold-monster': {
    level: 5,
    school: 'enchantment',
    classes: ['bard', 'sorcerer', 'warlock', 'wizard'],
    range: 90,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    targets: { more: 1, seen: true },
    save: { ability: 'wisdom', repeat: 'end' },
    effect: { conditions: ['paralyzed'] },
  },
  'insect-plague': {
    level: 5,
    school: 'conjuration',
    classes: ['cleric', 'druid', 'sorcerer'],
    range: 300,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: TEN_MINUTES,
    area: { shape: 'sphere', size: 20 },
    save: { ability: 'constitution', half: true },
    damage: [{ dice: '4d10', more: '1d10', type: 'piercing' }],
    lasting: {
      on: ['appear', 'enter', 'end'],
      limit: 'turn',
      terrain: { obscured: 'lightly', difficult: true },
    },
  },
  'legend-lore': {
    level: 5,
    school: 'divination',
    classes: ['bard', 'cleric', 'wizard'],
    time: TEN_MINUTES,
    range: 'self',
    components: {
      verbal: true,
      somatic: true,
      // Only the incense, 250 GP, is consumed.
      material: { cost: 450 * GP, consumed: true },
    },
  },
  'mass-cure-wounds': {
    level: 5,
    school: 'abjuration',
    classes: ['bard', 'cleric', 'druid'],
    range: 60,
    components: { verbal: true, somatic: true },
    area: { shape: 'sphere', size: 30, chosen: 6 },
    healing: { dice: '5d8', more: '1d8', ability: true },
  },
  mislead: {
    level: 5,
    school: 'illusion',
    classes: ['bard', 'warlock', 'wizard'],
    range: 'self',
    components: { somatic: true },
    concentration: true,
    duration: HOUR,
    // The double stays when the caster is seen again.
    endures: true,
    effect: {
      conditions: ['invisible'],
      endsOn: ['attacks', 'deals-damage', 'casts'],
    },
  },
  'modify-memory': {
    level: 5,
    school: 'enchantment',
    classes: ['bard', 'wizard'],
    range: 30,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: MINUTE,
    targets: { seen: true },
    save: { ability: 'wisdom' },
    effect: {
      conditions: ['charmed', 'incapacitated'],
      endsOn: ['takes-damage'],
    },
  },
  passwall: {
    level: 5,
    school: 'transmutation',
    classes: ['wizard'],
    range: 30,
    components: { verbal: true, somatic: true, material: {} },
    duration: HOUR,
    targets: THING,
  },
  'planar-binding': {
    level: 5,
    school: 'abjuration',
    classes: ['bard', 'cleric', 'druid', 'warlock', 'wizard'],
    time: HOUR,
    range: 60,
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 1000 * GP, consumed: true },
    },
    duration: hours(24),
    targets: { types: ['celestial', 'elemental', 'fey', 'fiend'] },
    save: { ability: 'charisma' },
    effect: {},
    from: {
      6: { duration: days(10) },
      7: { duration: days(30) },
      8: { duration: days(180) },
      9: { duration: days(366) },
    },
  },
  'raise-dead': {
    level: 5,
    school: 'necromancy',
    classes: ['bard', 'cleric', 'paladin'],
    time: HOUR,
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 500 * GP, consumed: true },
    },
    duration: 'dispelled',
    undispellable: true,
    immune: ({ creature }) => creature.type === 'undead',
    revives: 1,
    cures: ['poisoned'],
    // The ordeal of who comes back.
    effect: { data: { penalty: 4 } },
    definition: {
      onTest: {
        apply: (ctx, { id, data }) => {
          const value = -(data['penalty'] as number);
          ctx.update((draft) => {
            draft.bonuses.push({ label: id, value });
          });
        },
      },
      onEvent: {
        'long-rest': (ctx, effect, combat, id) => {
          const penalty = (effect.data['penalty'] as number) - 1;
          const data = { ...effect.data, penalty };
          combat.change(ctx, id, (value) =>
            penalty === 0
              ? endEffect(value, effect.id, effect.source)
              : applyEffect(value, { ...effect, data }),
          );
        },
      },
    },
  },
  reincarnate: {
    level: 5,
    school: 'necromancy',
    classes: ['druid'],
    time: HOUR,
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 1000 * GP, consumed: true },
    },
    targets: { types: HUMANOID },
    revives: 1,
  },
  scrying: {
    level: 5,
    school: 'divination',
    classes: ['bard', 'cleric', 'druid', 'warlock', 'wizard'],
    time: TEN_MINUTES,
    range: 'self',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 1000 * GP },
    },
    concentration: true,
    duration: TEN_MINUTES,
    effect: {},
  },
  seeming: {
    level: 5,
    school: 'illusion',
    classes: ['bard', 'sorcerer', 'wizard'],
    range: 30,
    components: { verbal: true, somatic: true },
    duration: hours(8),
    targets: { count: Infinity, seen: true },
    save: { ability: 'charisma' },
    effect: {},
  },
  'summon-dragon': {
    level: 5,
    school: 'conjuration',
    classes: ['wizard'],
    range: 60,
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 500 * GP },
    },
    concentration: true,
    duration: HOUR,
    targets: THING,
  },
  telekinesis: {
    level: 5,
    school: 'transmutation',
    classes: ['sorcerer', 'wizard'],
    range: 60,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: TEN_MINUTES,
    endures: true,
    options: {
      creature: {
        targets: { seen: true },
        save: { ability: 'strength' },
        effect: { conditions: ['restrained'], lasts: { turn: 'end' } },
      },
      object: { targets: THING },
    },
    immune: isHuger,
    again: { cost: 'action', switches: true },
  },
  'telepathic-bond': {
    level: 5,
    school: 'divination',
    classes: ['bard', 'wizard'],
    ritual: true,
    range: 30,
    components: { verbal: true, somatic: true, material: {} },
    duration: HOUR,
    targets: { count: 8 },
    effect: {},
  },
  'teleportation-circle': {
    level: 5,
    school: 'conjuration',
    classes: ['bard', 'sorcerer', 'warlock', 'wizard'],
    time: MINUTE,
    range: 10,
    components: {
      verbal: true,
      material: { cost: 50 * GP, consumed: true },
    },
    duration: { turn: 'end' },
    targets: THING,
  },
  'tree-stride': {
    level: 5,
    school: 'conjuration',
    classes: ['druid', 'ranger'],
    range: 'self',
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: MINUTE,
    effect: {},
  },
  'wall-of-force': {
    level: 5,
    school: 'evocation',
    classes: ['wizard'],
    range: 120,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: TEN_MINUTES,
    undispellable: true,
    options: {
      flat: { area: { shape: 'line', size: 100, height: 10 } },
      dome: { area: { shape: 'ring', size: 10, height: 10 } },
    },
    lasting: { on: [], terrain: { solid: true, clear: true } },
  },
  'wall-of-stone': {
    level: 5,
    school: 'evocation',
    classes: ['druid', 'sorcerer', 'wizard'],
    range: 120,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: TEN_MINUTES,
    // The panels, 6 or 3 inches thick.
    options: {
      thick: { area: { shape: 'line', size: 100, height: 10 } },
      thin: { area: { shape: 'line', size: 200, height: 10 } },
    },
    lasting: { on: [], terrain: { solid: true } },
  },
} satisfies Entries;
