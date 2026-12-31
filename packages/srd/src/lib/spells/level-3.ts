import {
  damageOrder,
  endEffect,
  findCombatant,
  healingOrder,
  type Damage,
} from '@fdw-dnd5/combat';
import { hasCondition } from '@fdw-dnd5/effects';
import { after, before } from '@fdw-kit/pipeline';
import { rollDice, type Dice } from '@fdw-tgk/dice';
import {
  CIRCLED,
  GP,
  HOUR,
  MINUTE,
  TEN_MINUTES,
  THING,
  addDice,
  byAbility,
  byType,
  hours,
  onTests,
  resist,
  saves,
  type Entries,
} from './shared.js';

/** The spells of level 3 of the SRD, by id. */
export const LEVEL_3 = {
  'animate-dead': {
    level: 3,
    school: 'necromancy',
    classes: ['cleric', 'wizard'],
    time: MINUTE,
    range: 10,
    components: { verbal: true, somatic: true, material: {} },
    targets: THING,
  },
  'beacon-of-hope': {
    level: 3,
    school: 'abjuration',
    classes: ['cleric'],
    range: 30,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: MINUTE,
    targets: { count: Infinity },
    effect: {},
    definition: {
      onTest: onTests(
        'advantage',
        ({ kind, ability, purpose }) =>
          purpose === 'death-save' || (kind === 'save' && ability === 'wisdom'),
      ),
      onHealed: {
        order: after(healingOrder.roll),
        apply: (ctx) => {
          ctx.update((draft) => {
            const faces = draft.rolls.map(() => (draft.dice as Dice).faces);
            draft.rolls = faces;
          });
        },
      },
    },
  },
  'bestow-curse': {
    level: 3,
    school: 'necromancy',
    classes: ['bard', 'cleric', 'wizard'],
    range: 'touch',
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: MINUTE,
    save: { ability: 'wisdom' },
    // One ability, the attacks on the caster, the turns, or the damage it deals.
    options: {
      ...byAbility(() => ({})),
      attacks: {},
      turns: {},
      damage: {},
    },
    effect: { data: { curse: true } },
    from: {
      4: { duration: TEN_MINUTES },
      5: { concentration: false, duration: hours(8) },
      7: { concentration: false, duration: hours(24) },
      9: { concentration: false, duration: 'dispelled' },
    },
    definition: {
      bySource: true,
      onTest: onTests(
        'disadvantage',
        ({ kind, ability, target }, { source, data }) =>
          kind === 'attack'
            ? data['option'] === 'attacks' && target?.id === source
            : ability === data['option'],
      ),
      onTurnStart: {
        apply: async (ctx, effect, combat) => {
          if (effect.data['option'] !== 'turns') return;
          const id = ctx.value.turn.current as string;
          if (await saves(ctx, effect, combat, id, 'wisdom')) return;
          combat.change(ctx, id, ({ budget, ...value }) => ({
            ...value,
            dodging: true,
            budget: { ...budget, action: false },
          }));
        },
      },
      onDamageTaken: {
        order: before(damageOrder.roll),
        apply: (ctx, { id, source, data }) => {
          const { strike, spell, bearers, fixed } = ctx.value;
          const isDealt =
            (strike || spell) && !fixed && bearers.attacker?.id === source;
          if (data['option'] === 'damage' && isDealt)
            addDice(ctx, id, '1d8', 'necrotic');
        },
      },
    },
  },
  blink: {
    level: 3,
    school: 'transmutation',
    classes: ['sorcerer', 'wizard'],
    range: 'self',
    components: { verbal: true, somatic: true },
    duration: MINUTE,
    effect: {},
    definition: {
      onTurnStart: {
        apply: (ctx, effect, combat) => {
          if (!effect.modifiers.away) return;
          combat.apply(ctx, ctx.value.turn.current as string, {
            ...effect,
            modifiers: {},
          });
        },
      },
      onTurnEnd: {
        apply: (ctx, effect, combat) => {
          if (rollDice('1d6', combat.roller).total < 4) return;
          const modifiers = { away: true };
          combat.apply(ctx, ctx.value.turn.current as string, {
            ...effect,
            modifiers,
          });
        },
      },
    },
  },
  'call-lightning': {
    level: 3,
    school: 'conjuration',
    classes: ['druid'],
    range: 120,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: TEN_MINUTES,
    area: { shape: 'sphere', size: 5 },
    save: { ability: 'dexterity', half: true },
    // The storm is already there.
    options: {
      cloud: { damage: [{ dice: '3d10', more: '1d10', type: 'lightning' }] },
      storm: { damage: [{ dice: '4d10', more: '1d10', type: 'lightning' }] },
    },
    again: { cost: 'action' },
  },
  clairvoyance: {
    level: 3,
    school: 'divination',
    classes: ['bard', 'cleric', 'sorcerer', 'wizard'],
    time: TEN_MINUTES,
    range: 5280,
    components: { verbal: true, somatic: true, material: { cost: 100 * GP } },
    concentration: true,
    duration: TEN_MINUTES,
    targets: THING,
  },
  'conjure-animals': {
    level: 3,
    school: 'conjuration',
    classes: ['druid', 'ranger'],
    range: 60,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: TEN_MINUTES,
    // The pack, and what is within 10 feet of it.
    area: { shape: 'square', size: 30 },
    save: { ability: 'dexterity' },
    damage: [{ dice: '3d10', more: '1d10', type: 'slashing' }],
    lasting: {
      on: ['enter', 'end'],
      limit: 'turn',
      spares: true,
      moves: { cost: null, feet: 30 },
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
  'create-food-and-water': {
    level: 3,
    school: 'conjuration',
    classes: ['cleric', 'paladin'],
    range: 30,
    components: { verbal: true, somatic: true },
    targets: THING,
  },
  daylight: {
    level: 3,
    school: 'evocation',
    classes: ['cleric', 'druid', 'paladin', 'ranger', 'sorcerer'],
    range: 60,
    components: { verbal: true, somatic: true },
    duration: HOUR,
    area: { shape: 'sphere', size: 60 },
    lasting: { on: [], light: 'bright', glow: 60, dispels: 3, portable: true },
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
  fear: {
    level: 3,
    school: 'illusion',
    classes: ['bard', 'sorcerer', 'warlock', 'wizard'],
    range: 'self',
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    area: { shape: 'cone', size: 30 },
    save: { ability: 'wisdom' },
    disarms: true,
    effect: { conditions: ['frightened'] },
    definition: {
      onTurnEnd: {
        apply: async (ctx, effect, combat) => {
          const id = ctx.value.turn.current as string;
          // Without a map, the game has the save rolled.
          if (combat.sees(ctx.value, id, effect.source as string) !== false)
            return;
          await resist(ctx, effect, combat, id, 'wisdom');
        },
      },
    },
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
  fly: {
    level: 3,
    school: 'transmutation',
    classes: ['sorcerer', 'warlock', 'wizard'],
    range: 'touch',
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: TEN_MINUTES,
    targets: { more: 1 },
    effect: { modifiers: { speeds: { fly: 60 }, hovers: true } },
  },
  'gaseous-form': {
    level: 3,
    school: 'transmutation',
    classes: ['sorcerer', 'warlock', 'wizard'],
    range: 'touch',
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: HOUR,
    targets: { more: 1 },
    undone: { by: 'bearer' },
    effect: {
      modifiers: {
        onlySpeeds: { fly: 10 },
        hovers: true,
        resists: ['bludgeoning', 'piercing', 'slashing'],
        wards: ['prone'],
        denies: ['attack', 'cast'],
        mute: true,
      },
    },
    definition: {
      onTest: onTests(
        'advantage',
        ({ kind, ability }) =>
          kind === 'save' &&
          ['strength', 'dexterity', 'constitution'].includes(ability),
      ),
      onHurt: {
        apply: (ctx, { id, source }, combat) => {
          const { target } = ctx.value.pending.damage as Damage;
          if (findCombatant(ctx.value, target).hitPoints.current > 0) return;
          combat.change(ctx, target, (value) => endEffect(value, id, source));
        },
      },
    },
  },
  'glyph-of-warding': {
    level: 3,
    school: 'abjuration',
    classes: ['bard', 'cleric', 'wizard'],
    time: HOUR,
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 200 * GP, consumed: true },
    },
    duration: 'dispelled',
    // An explosive rune: its area waits for the game, which says when it bursts.
    area: { shape: 'sphere', size: 20 },
    save: { ability: 'dexterity', half: true },
    options: byType(
      ['acid', 'cold', 'fire', 'lightning', 'thunder'],
      (type) => ({
        damage: [{ dice: '5d8', more: '1d8', type }],
      }),
    ),
    lasting: { on: [] },
  },
  haste: {
    level: 3,
    school: 'transmutation',
    classes: ['sorcerer', 'wizard'],
    range: 30,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    targets: { seen: true },
    // The action it adds is that of `hasten`.
    effect: {
      modifiers: { doublesSpeed: true, armorClass: 2 },
      leaves: {
        id: 'lethargy',
        conditions: ['incapacitated'],
        modifiers: { stops: true },
      },
    },
    definition: {
      onTest: onTests(
        'advantage',
        ({ kind, ability }) => kind === 'save' && ability === 'dexterity',
      ),
    },
  },
  'hypnotic-pattern': {
    level: 3,
    school: 'illusion',
    classes: ['bard', 'sorcerer', 'warlock', 'wizard'],
    range: 120,
    components: { somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    area: { shape: 'cube', size: 30 },
    save: { ability: 'wisdom' },
    immune: (target) => hasCondition(target, 'blinded'),
    effect: {
      conditions: ['charmed', 'incapacitated'],
      modifiers: { stops: true },
      endsOn: ['takes-damage'],
    },
    undone: { by: 'anyone' },
  },
  'lightning-bolt': {
    level: 3,
    school: 'evocation',
    classes: ['sorcerer', 'wizard'],
    range: 'self',
    components: { verbal: true, somatic: true, material: {} },
    area: { shape: 'line', size: 100 },
    save: { ability: 'dexterity', half: true },
    damage: [{ dice: '8d6', more: '1d6', type: 'lightning' }],
  },
  'magic-circle': {
    level: 3,
    school: 'abjuration',
    classes: ['cleric', 'paladin', 'warlock', 'wizard'],
    time: MINUTE,
    range: 10,
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 100 * GP, consumed: true },
    },
    duration: HOUR,
    area: { shape: 'cylinder', size: 10, height: 20 },
    options: Object.fromEntries(
      CIRCLED.map((type) => [
        type,
        {
          lasting: {
            on: [],
            bars: { types: [type] },
            inside: {
              modifiers: {
                wardsFrom: {
                  types: [type],
                  conditions: ['charmed', 'frightened'],
                },
              },
            },
          },
        },
      ]),
    ),
    from: Object.fromEntries(
      [4, 5, 6, 7, 8, 9].map((level) => [
        level,
        { duration: hours(level - 2) },
      ]),
    ),
    definition: {
      onTargeted: onTests(
        'disadvantage',
        ({ roller }, { modifiers }) =>
          modifiers.wardsFrom?.types.includes(roller.type) === true,
      ),
    },
  },
  'major-image': {
    level: 3,
    school: 'illusion',
    classes: ['bard', 'sorcerer', 'warlock', 'wizard'],
    range: 120,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: TEN_MINUTES,
    targets: THING,
    from: { 4: { concentration: false, duration: 'dispelled' } },
  },
  'mass-healing-word': {
    level: 3,
    school: 'abjuration',
    classes: ['bard', 'cleric'],
    time: 'bonusAction',
    range: 60,
    components: { verbal: true },
    targets: { count: 6, seen: true },
    healing: { dice: '2d4', more: '1d4', ability: true },
  },
  'meld-into-stone': {
    level: 3,
    school: 'transmutation',
    classes: ['cleric', 'druid', 'ranger'],
    ritual: true,
    range: 'touch',
    components: { verbal: true, somatic: true },
    duration: hours(8),
    targets: THING,
  },
  nondetection: {
    level: 3,
    school: 'abjuration',
    classes: ['bard', 'ranger', 'wizard'],
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 25 * GP, consumed: true },
    },
    duration: hours(8),
    targets: THING,
    effect: {},
  },
  'phantom-steed': {
    level: 3,
    school: 'illusion',
    classes: ['wizard'],
    time: MINUTE,
    ritual: true,
    range: 30,
    components: { verbal: true, somatic: true },
    duration: HOUR,
    targets: THING,
  },
  'plant-growth': {
    level: 3,
    school: 'transmutation',
    classes: ['bard', 'druid', 'ranger'],
    range: 150,
    components: { verbal: true, somatic: true },
    // The overgrowth; the enrichment of the crops is up to the game.
    area: { shape: 'cylinder', size: 100, height: 5 },
    lasting: { on: [], terrain: { difficult: true } },
  },
  'protection-from-energy': {
    level: 3,
    school: 'abjuration',
    classes: ['cleric', 'druid', 'ranger', 'sorcerer', 'wizard'],
    range: 'touch',
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: HOUR,
    options: byType(
      ['acid', 'cold', 'fire', 'lightning', 'thunder'],
      (type) => ({
        effect: { modifiers: { resists: [type] } },
      }),
    ),
  },
  'remove-curse': {
    level: 3,
    school: 'abjuration',
    classes: ['cleric', 'paladin', 'warlock', 'wizard'],
    range: 'touch',
    components: { verbal: true, somatic: true },
    lifts: true,
  },
  revivify: {
    level: 3,
    school: 'necromancy',
    classes: ['cleric', 'druid', 'paladin', 'ranger'],
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 300 * GP, consumed: true },
    },
    revives: 1,
  },
  sending: {
    level: 3,
    school: 'divination',
    classes: ['bard', 'cleric', 'wizard'],
    range: Infinity,
    components: { verbal: true, somatic: true, material: {} },
    targets: THING,
  },
  'sleet-storm': {
    level: 3,
    school: 'conjuration',
    classes: ['druid', 'sorcerer', 'wizard'],
    range: 150,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    area: { shape: 'cylinder', size: 20, height: 40 },
    save: { ability: 'dexterity' },
    prone: true,
    distracts: true,
    lasting: {
      on: ['enter', 'start'],
      limit: 'turn',
      terrain: { difficult: true, obscured: 'heavily' },
    },
  },
  slow: {
    level: 3,
    school: 'transmutation',
    classes: ['bard', 'sorcerer', 'wizard'],
    range: 120,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    area: { shape: 'cube', size: 40, chosen: 6 },
    save: { ability: 'wisdom', repeat: 'end' },
    effect: {
      modifiers: {
        halvesSpeed: true,
        armorClass: -2,
        denies: ['reaction'],
        oneAction: true,
        oneAttack: true,
        fumbles: 25,
      },
    },
    definition: {
      onTest: {
        apply: (ctx, { id }) => {
          const { kind, ability } = ctx.value;
          if (kind !== 'save' || ability !== 'dexterity') return;
          ctx.update((draft) => {
            draft.bonuses.push({ label: id, value: -2 });
          });
        },
      },
    },
  },
  'speak-with-dead': {
    level: 3,
    school: 'necromancy',
    classes: ['bard', 'cleric', 'wizard'],
    range: 10,
    components: { verbal: true, somatic: true, material: {} },
    duration: TEN_MINUTES,
    targets: THING,
  },
  'speak-with-plants': {
    level: 3,
    school: 'transmutation',
    classes: ['bard', 'druid', 'ranger'],
    range: 'self',
    components: { verbal: true, somatic: true },
    duration: TEN_MINUTES,
    effect: {},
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
  'stinking-cloud': {
    level: 3,
    school: 'conjuration',
    classes: ['bard', 'sorcerer', 'wizard'],
    range: 90,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    area: { shape: 'sphere', size: 20 },
    save: { ability: 'constitution' },
    effect: {
      conditions: ['poisoned'],
      modifiers: { denies: ['action', 'bonusAction'] },
      lasts: { turn: 'this' },
    },
    lasting: { on: ['start'], terrain: { obscured: 'heavily' } },
  },
  'tiny-hut': {
    level: 3,
    school: 'evocation',
    classes: ['bard', 'wizard'],
    time: MINUTE,
    ritual: true,
    range: 'self',
    components: { verbal: true, somatic: true, material: {} },
    duration: hours(8),
  },
  tongues: {
    level: 3,
    school: 'divination',
    classes: ['bard', 'cleric', 'sorcerer', 'warlock', 'wizard'],
    range: 'touch',
    components: { verbal: true, material: {} },
    duration: HOUR,
    effect: {},
  },
  'vampiric-touch': {
    level: 3,
    school: 'necromancy',
    classes: ['sorcerer', 'warlock', 'wizard'],
    range: 'touch',
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: MINUTE,
    attack: 'melee',
    damage: [{ dice: '3d6', more: '1d6', type: 'necrotic' }],
    drains: true,
    again: { cost: 'action' },
  },
  'water-breathing': {
    level: 3,
    school: 'transmutation',
    classes: ['druid', 'ranger', 'sorcerer', 'wizard'],
    ritual: true,
    range: 30,
    components: { verbal: true, somatic: true, material: {} },
    duration: hours(24),
    targets: { count: 10 },
    effect: {},
  },
  'water-walk': {
    level: 3,
    school: 'transmutation',
    classes: ['cleric', 'druid', 'ranger', 'sorcerer'],
    ritual: true,
    range: 30,
    components: { verbal: true, somatic: true, material: {} },
    duration: HOUR,
    targets: { count: 10 },
    effect: {},
  },
  'wind-wall': {
    level: 3,
    school: 'evocation',
    classes: ['druid', 'ranger'],
    range: 120,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    area: { shape: 'line', size: 50, height: 15 },
    save: { ability: 'strength', half: true },
    damage: [{ dice: '4d8', type: 'bludgeoning' }],
    lasting: { on: ['appear'] },
  },
} satisfies Entries;
