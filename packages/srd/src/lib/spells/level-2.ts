import {
  damageOrder,
  endEffect,
  findCombatant,
  valueOf,
  type CombatTest,
  type Damage,
  type Status,
} from '@fdw-dnd5/combat';
import type { DamageType } from '@fdw-dnd5/core';
import { hasCondition } from '@fdw-dnd5/effects';
import { UNARMED_STRIKE } from '@fdw-dnd5/equipment';
import { after } from '@fdw-kit/pipeline';
import { rollDice } from '@fdw-tgk/dice';
import {
  BREATHS,
  GP,
  HOUR,
  MINUTE,
  TEN_MINUTES,
  THING,
  byAbility,
  byType,
  grownBy,
  hours,
  isTooFar,
  lessen,
  magicBonus,
  onTests,
  seesThrough,
  torment,
  withAbility,
  type Entries,
} from './shared.js';

/** The spells of level 2 of the SRD, by id. */
export const LEVEL_2 = {
  'acid-arrow': {
    level: 2,
    school: 'evocation',
    classes: ['wizard'],
    range: 90,
    components: { verbal: true, somatic: true, material: {} },
    duration: { turn: 'end', of: 'target' },
    attack: 'ranged',
    splash: true,
    damage: [{ dice: '4d4', more: '1d4', type: 'acid' }],
    effect: {},
    definition: {
      onTurnEnd: {
        apply: (ctx, effect, combat) =>
          torment(
            ctx,
            effect,
            combat,
            { count: 2 + grownBy(effect), faces: 4 },
            'acid',
          ),
      },
    },
  },
  aid: {
    level: 2,
    school: 'abjuration',
    classes: ['bard', 'cleric', 'druid', 'paladin', 'ranger'],
    range: 30,
    components: { verbal: true, somatic: true, material: {} },
    duration: hours(8),
    targets: { count: 3 },
    effect: { modifiers: { maximum: 5 } },
    from: Object.fromEntries(
      [3, 4, 5, 6, 7, 8, 9].map((level) => [
        level,
        { effect: { modifiers: { maximum: 5 * (level - 1) } } },
      ]),
    ),
  },
  'alter-self': {
    level: 2,
    school: 'transmutation',
    classes: ['sorcerer', 'wizard'],
    range: 'self',
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: HOUR,
    effect: {},
    options: {
      aquatic: { effect: { modifiers: { speeds: { swim: 'walk' } } } },
      appearance: {},
      claws: { effect: { data: { natural: 'slashing' } } },
      fangs: { effect: { data: { natural: 'piercing' } } },
      horns: { effect: { data: { natural: 'piercing' } } },
      hooves: { effect: { data: { natural: 'bludgeoning' } } },
    },
    again: { cost: 'action' },
    definition: {
      onAttack: withAbility(
        (weapon, { data }) => 'natural' in data && weapon === UNARMED_STRIKE.id,
      ),
      onDamageDealt: {
        apply: (ctx, { data }) => {
          const { natural } = data;
          if (
            natural === undefined ||
            ctx.value.strike?.weapon.id !== UNARMED_STRIKE.id
          )
            return;
          ctx.update(({ parts: [part] }) => {
            part.dice = { count: 1, faces: 6, modifier: 0 };
            part.type = natural as DamageType;
          });
        },
      },
    },
  },
  'animal-messenger': {
    level: 2,
    school: 'enchantment',
    classes: ['bard', 'druid', 'ranger'],
    ritual: true,
    range: 30,
    components: { verbal: true, somatic: true, material: {} },
    duration: hours(24),
    targets: { seen: true, types: ['beast'] },
    save: { ability: 'charisma' },
    immune: ({ creature }) => creature.size !== 'tiny',
    effect: {},
    from: Object.fromEntries(
      [3, 4, 5, 6, 7, 8, 9].map((level) => [
        level,
        { duration: hours(24 + 48 * (level - 2)) },
      ]),
    ),
  },
  'arcane-lock': {
    level: 2,
    school: 'abjuration',
    classes: ['wizard'],
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 25 * GP, consumed: true },
    },
    duration: 'dispelled',
    targets: THING,
  },
  'arcanists-magic-aura': {
    level: 2,
    school: 'illusion',
    classes: ['wizard'],
    range: 'touch',
    components: { verbal: true, somatic: true, material: {} },
    duration: hours(24),
    targets: THING,
    effect: {},
  },
  augury: {
    level: 2,
    school: 'divination',
    classes: ['cleric', 'druid', 'wizard'],
    time: MINUTE,
    ritual: true,
    range: 'self',
    components: { verbal: true, somatic: true, material: { cost: 25 * GP } },
  },
  barkskin: {
    level: 2,
    school: 'transmutation',
    classes: ['druid', 'ranger'],
    time: 'bonusAction',
    range: 'touch',
    components: { verbal: true, somatic: true, material: {} },
    duration: HOUR,
    effect: { modifiers: { armorMinimum: 17 } },
  },
  blindnessdeafness: {
    level: 2,
    school: 'transmutation',
    classes: ['bard', 'cleric', 'sorcerer', 'wizard'],
    range: 120,
    components: { verbal: true },
    duration: MINUTE,
    targets: { more: 1, seen: true },
    save: { ability: 'constitution', repeat: 'end' },
    options: {
      blinded: { effect: { conditions: ['blinded'] } },
      deafened: { effect: { conditions: ['deafened'] } },
    },
  },
  blur: {
    level: 2,
    school: 'illusion',
    classes: ['sorcerer', 'wizard'],
    range: 'self',
    components: { verbal: true },
    concentration: true,
    duration: MINUTE,
    effect: {},
    definition: {
      onTargeted: onTests('disadvantage', (test) => !seesThrough(test)),
    },
  },
  'calm-emotions': {
    level: 2,
    school: 'enchantment',
    classes: ['bard', 'cleric'],
    range: 60,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: MINUTE,
    area: { shape: 'sphere', size: 20 },
    targets: { types: ['humanoid'] },
    save: { ability: 'charisma' },
    // The same one for all.
    options: {
      calm: { effect: { modifiers: { wards: ['charmed', 'frightened'] } } },
      indifferent: { effect: { endsOn: ['takes-damage'] } },
    },
  },
  'continual-flame': {
    level: 2,
    school: 'evocation',
    classes: ['cleric', 'druid', 'wizard'],
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 50 * GP, consumed: true },
    },
    duration: 'dispelled',
    area: { shape: 'sphere', size: 20 },
    lasting: { on: [], light: 'bright', glow: 20, portable: true },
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
    lasting: { on: [], dark: true, dispels: 2, portable: true },
  },
  darkvision: {
    level: 2,
    school: 'transmutation',
    classes: ['druid', 'ranger', 'sorcerer', 'wizard'],
    range: 'touch',
    components: { verbal: true, somatic: true, material: {} },
    duration: hours(8),
    effect: { modifiers: { senses: { darkvision: 150 } } },
  },
  'detect-thoughts': {
    level: 2,
    school: 'divination',
    classes: ['bard', 'sorcerer', 'wizard'],
    range: 'self',
    components: { verbal: true, somatic: true, material: { cost: 1 } },
    concentration: true,
    duration: MINUTE,
    effect: {},
  },
  'dragons-breath': {
    level: 2,
    school: 'transmutation',
    classes: ['sorcerer', 'wizard'],
    time: 'bonusAction',
    range: 'touch',
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    options: byType(BREATHS, () => ({})),
    effect: {},
    again: {
      cost: 'action',
      by: 'bearer',
      range: 'self',
      effect: undefined,
      area: { shape: 'cone', size: 15 },
      save: { ability: 'dexterity', half: true },
      options: byType(BREATHS, (type) => ({
        damage: [{ dice: '3d6', more: '1d6', type }],
      })),
    },
  },
  'enhance-ability': {
    level: 2,
    school: 'transmutation',
    classes: ['bard', 'cleric', 'druid', 'ranger', 'sorcerer', 'wizard'],
    range: 'touch',
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: HOUR,
    targets: { more: 1 },
    // The same one for all.
    options: byAbility(
      () => ({}),
      ['strength', 'dexterity', 'intelligence', 'wisdom', 'charisma'],
    ),
    effect: {},
    definition: {
      onTest: onTests(
        'advantage',
        ({ kind, ability }, { data }) =>
          kind === 'check' && ability === data['option'],
      ),
    },
  },
  enlargereduce: {
    level: 2,
    school: 'transmutation',
    classes: ['bard', 'druid', 'sorcerer', 'wizard'],
    range: 30,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    targets: { seen: true },
    save: { ability: 'constitution' },
    options: {
      enlarge: { effect: { modifiers: { grows: 1 } } },
      reduce: { effect: { modifiers: { grows: -1 } } },
    },
    definition: {
      onTest: {
        apply: (ctx, { id, data }) => {
          const { kind, ability } = ctx.value;
          if (kind === 'attack' || ability !== 'strength') return;
          ctx.update((draft) => {
            draft[
              data['option'] === 'enlarge' ? 'advantage' : 'disadvantage'
            ].push(id);
          });
        },
      },
      onDamageDealt: {
        order: after(damageOrder.roll),
        apply: (ctx, { id, data }, { roller }) => {
          const { strike, critical } = ctx.value;
          if (!strike) return;
          if (data['option'] === 'reduce') {
            lessen(ctx, id, '1d4', roller, 1);
            return;
          }
          const { rolls } = rollDice(critical ? '2d4' : '1d4', roller);
          ctx.update(({ parts }) => {
            const dice = { count: 1, faces: 4, modifier: 0 };
            parts.push({
              dice,
              rolls,
              type: parts[0].type,
              bonuses: [],
              source: id,
            });
          });
        },
      },
    },
  },
  enthrall: {
    level: 2,
    school: 'enchantment',
    classes: ['bard', 'warlock'],
    range: 60,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: MINUTE,
    targets: { count: Infinity, seen: true },
    save: { ability: 'wisdom' },
    effect: {},
    definition: {
      onTest: {
        apply: (ctx, { id }) => {
          if (ctx.value.skill !== 'perception') return;
          ctx.update((draft) => {
            draft.bonuses.push({ label: id, value: -10 });
          });
        },
      },
    },
  },
  'find-steed': {
    level: 2,
    school: 'conjuration',
    classes: ['paladin'],
    range: 30,
    components: { verbal: true, somatic: true },
    targets: THING,
  },
  'find-traps': {
    level: 2,
    school: 'divination',
    classes: ['cleric', 'druid', 'ranger'],
    range: 120,
    components: { verbal: true, somatic: true },
    targets: THING,
  },
  'flame-blade': {
    level: 2,
    school: 'evocation',
    classes: ['druid', 'sorcerer'],
    time: 'bonusAction',
    range: 'self',
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: TEN_MINUTES,
    effect: { modifiers: { sheds: { bright: 10, dim: 10 } } },
    again: {
      cost: 'action',
      range: 'touch',
      effect: undefined,
      attack: 'melee',
      damage: [{ dice: '3d6', more: '1d6', type: 'fire', ability: true }],
    },
  },
  'flaming-sphere': {
    level: 2,
    school: 'conjuration',
    classes: ['druid', 'sorcerer', 'wizard'],
    range: 60,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    area: { shape: 'square', size: 5 },
    save: { ability: 'dexterity', half: true },
    damage: [{ dice: '2d6', more: '1d6', type: 'fire' }],
    lasting: {
      on: ['enter', 'end'],
      beside: 5,
      sheds: { bright: 20, dim: 20 },
      moves: { cost: 'bonusAction', feet: 30 },
    },
  },
  'gentle-repose': {
    level: 2,
    school: 'necromancy',
    classes: ['cleric', 'paladin', 'wizard'],
    ritual: true,
    range: 'touch',
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 2, consumed: true },
    },
    duration: { amount: 10, unit: 'day' },
    targets: THING,
  },
  'gust-of-wind': {
    level: 2,
    school: 'evocation',
    classes: ['druid', 'ranger', 'sorcerer', 'wizard'],
    range: 'self',
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    area: { shape: 'line', size: 60, width: 10 },
    save: { ability: 'strength' },
    push: 15,
    lasting: {
      on: ['appear', 'end'],
      follows: true,
      moves: { cost: 'bonusAction', feet: 0, turns: true },
    },
  },
  'heat-metal': {
    level: 2,
    school: 'transmutation',
    classes: ['bard', 'druid'],
    range: 60,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    // Who holds the object, or wears it.
    targets: { seen: true },
    damage: [{ dice: '2d8', more: '1d8', type: 'fire' }],
    options: {
      held: { then: { save: { ability: 'constitution' }, disarms: true } },
      worn: {
        then: {
          save: { ability: 'constitution' },
          effect: { lasts: { turn: 'start' } },
        },
      },
    },
    again: { cost: 'bonusAction', same: true },
    definition: {
      onTest: onTests('disadvantage', ({ kind }) => kind !== 'save'),
    },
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
  knock: {
    level: 2,
    school: 'transmutation',
    classes: ['bard', 'sorcerer', 'wizard'],
    range: 60,
    components: { verbal: true },
    targets: THING,
  },
  'lesser-restoration': {
    level: 2,
    school: 'abjuration',
    classes: ['bard', 'cleric', 'druid', 'paladin', 'ranger'],
    time: 'bonusAction',
    range: 'touch',
    components: { verbal: true, somatic: true },
    options: {
      blinded: { cures: ['blinded'] },
      deafened: { cures: ['deafened'] },
      paralyzed: { cures: ['paralyzed'] },
      poisoned: { cures: ['poisoned'] },
    },
  },
  levitate: {
    level: 2,
    school: 'transmutation',
    classes: ['sorcerer', 'wizard'],
    range: 60,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: TEN_MINUTES,
    targets: { seen: true },
    save: { ability: 'constitution' },
    // How high it is, the game says.
    effect: { modifiers: { stops: true, hovers: true } },
  },
  'locate-animals-or-plants': {
    level: 2,
    school: 'divination',
    classes: ['bard', 'druid', 'ranger'],
    ritual: true,
    range: 'self',
    components: { verbal: true, somatic: true, material: {} },
  },
  'locate-object': {
    level: 2,
    school: 'divination',
    classes: ['bard', 'cleric', 'druid', 'paladin', 'ranger', 'wizard'],
    range: 'self',
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: TEN_MINUTES,
    effect: {},
  },
  'magic-mouth': {
    level: 2,
    school: 'illusion',
    classes: ['bard', 'wizard'],
    time: MINUTE,
    ritual: true,
    range: 30,
    components: {
      verbal: true,
      somatic: true,
      material: { cost: 10 * GP, consumed: true },
    },
    duration: 'dispelled',
    targets: THING,
  },
  'magic-weapon': {
    level: 2,
    school: 'transmutation',
    classes: ['paladin', 'ranger', 'sorcerer', 'wizard'],
    time: 'bonusAction',
    range: 'touch',
    components: { verbal: true, somatic: true },
    duration: HOUR,
    once: true,
    weapons: 'any',
    // Of who holds the weapon.
    effect: {},
    definition: {
      onTest: {
        apply: (ctx, { id, data }) => {
          const { kind, weapon } = ctx.value;
          if (kind !== 'attack' || weapon?.id !== data['weapon']) return;
          ctx.update((draft) => {
            draft.bonuses.push({ label: id, value: magicBonus(data) });
          });
        },
      },
      onDamageDealt: {
        apply: (ctx, { id, data }) => {
          if (ctx.value.strike?.weapon.id !== data['weapon']) return;
          ctx.update(({ parts: [part] }) => {
            part.bonuses.push({ label: id, value: magicBonus(data) });
          });
        },
      },
    },
  },
  'mind-spike': {
    level: 2,
    school: 'divination',
    classes: ['sorcerer', 'warlock', 'wizard'],
    range: 120,
    components: { somatic: true },
    concentration: true,
    duration: HOUR,
    targets: { seen: true },
    save: { ability: 'wisdom', half: true },
    damage: [{ dice: '3d8', more: '1d8', type: 'psychic' }],
    effect: {},
  },
  'mirror-image': {
    level: 2,
    school: 'illusion',
    classes: ['bard', 'sorcerer', 'warlock', 'wizard'],
    range: 'self',
    components: { verbal: true, somatic: true },
    duration: MINUTE,
    effect: { data: { images: 3 } },
    definition: {
      onAttacked: {
        apply: (ctx, effect, combat) => {
          const test = ctx.value.pending.test as CombatTest;
          const images = effect.data['images'] as number;
          if (
            !test.result?.success ||
            hasCondition(test.roller, 'blinded') ||
            seesThrough(test)
          )
            return;
          const { rolls } = rollDice(`${images}d6`, combat.roller);
          if (rolls.every((roll) => roll < 3)) return;
          ctx.update(({ pending }) => {
            Object.assign((pending.test as CombatTest).result as object, {
              success: false,
              critical: false,
            });
          });
          const { id } = test.target as Status;
          if (images === 1)
            combat.change(ctx, id, (value) =>
              endEffect(value, effect.id, effect.source),
            );
          else
            combat.apply(ctx, id, {
              ...effect,
              data: { ...effect.data, images: images - 1 },
            });
        },
      },
    },
  },
  'misty-step': {
    level: 2,
    school: 'conjuration',
    classes: ['sorcerer', 'warlock', 'wizard'],
    time: 'bonusAction',
    range: 'self',
    components: { verbal: true },
    teleports: 30,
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
  'pass-without-trace': {
    level: 2,
    school: 'abjuration',
    classes: ['druid', 'ranger'],
    range: 'self',
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: HOUR,
    area: { shape: 'emanation', size: 30 },
    lasting: { on: [], inside: {}, self: true, spares: true },
    definition: {
      onTest: {
        apply: (ctx, { id }) => {
          if (ctx.value.skill !== 'stealth') return;
          ctx.update((draft) => {
            draft.bonuses.push({ label: id, value: 10 });
          });
        },
      },
    },
  },
  'phantasmal-force': {
    level: 2,
    school: 'illusion',
    classes: ['bard', 'sorcerer', 'wizard'],
    range: 60,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    targets: { seen: true },
    save: { ability: 'intelligence' },
    effect: {},
    undone: { skill: 'investigation', by: 'bearer' },
    // When the phantasm is close enough.
    again: {
      cost: null,
      same: true,
      save: undefined,
      effect: undefined,
      damage: [{ dice: '2d8', type: 'psychic' }],
    },
  },
  'prayer-of-healing': {
    level: 2,
    school: 'abjuration',
    classes: ['cleric', 'paladin'],
    time: TEN_MINUTES,
    range: 30,
    components: { verbal: true },
    targets: { count: 5 },
    healing: { dice: '2d8', more: '1d8' },
    immune: ({ effects }) =>
      effects.some(({ id }) => id === 'prayer-of-healing'),
    effect: { endsOn: ['long-rest'] },
  },
  'protection-from-poison': {
    level: 2,
    school: 'abjuration',
    classes: ['cleric', 'druid', 'paladin', 'ranger'],
    range: 'touch',
    components: { verbal: true, somatic: true },
    duration: HOUR,
    cures: ['poisoned'],
    effect: { modifiers: { resists: ['poison'] } },
    definition: {
      onTest: onTests(
        'advantage',
        ({ kind, against }) => kind === 'save' && against.includes('poisoned'),
      ),
    },
  },
  'ray-of-enfeeblement': {
    level: 2,
    school: 'necromancy',
    classes: ['warlock', 'wizard'],
    range: 60,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: MINUTE,
    save: { ability: 'constitution', repeat: 'end' },
    effect: {},
    resisted: { endsOn: ['attacks'] },
    definition: {
      onTest: onTests('disadvantage', ({ kind, ability }, { data }) =>
        data['resisted'] === true ? kind === 'attack' : ability === 'strength',
      ),
      onDamageDealt: {
        order: after(damageOrder.roll),
        apply: (ctx, { id, data }, { roller }) => {
          if (data['resisted'] !== true) lessen(ctx, id, '1d8', roller, 0);
        },
      },
    },
  },
  'rope-trick': {
    level: 2,
    school: 'transmutation',
    classes: ['wizard'],
    range: 'touch',
    components: { verbal: true, somatic: true, material: {} },
    duration: HOUR,
    targets: THING,
  },
  'scorching-ray': {
    level: 2,
    school: 'evocation',
    classes: ['sorcerer', 'wizard'],
    range: 120,
    components: { verbal: true, somatic: true },
    targets: { count: 3, more: 1, repeat: true },
    attack: 'ranged',
    damage: [{ dice: '2d6', type: 'fire' }],
  },
  'see-invisibility': {
    level: 2,
    school: 'divination',
    classes: ['bard', 'sorcerer', 'wizard'],
    range: 'self',
    components: { verbal: true, somatic: true, material: {} },
    duration: HOUR,
    effect: { modifiers: { seesInvisible: true } },
  },
  shatter: {
    level: 2,
    school: 'evocation',
    classes: ['bard', 'sorcerer', 'wizard'],
    range: 60,
    components: { verbal: true, somatic: true, material: {} },
    area: { shape: 'sphere', size: 10 },
    save: {
      ability: 'constitution',
      half: true,
      mode: ({ creature }) =>
        creature.type === 'construct' ? 'disadvantage' : null,
    },
    damage: [{ dice: '3d8', more: '1d8', type: 'thunder' }],
  },
  'shining-smite': {
    level: 2,
    school: 'transmutation',
    classes: ['paladin'],
    time: 'bonusAction',
    trigger: { on: 'strike', melee: true },
    range: 'self',
    components: { verbal: true },
    concentration: true,
    duration: MINUTE,
    damage: [{ dice: '2d6', more: '1d6', type: 'radiant' }],
    effect: {
      modifiers: { sheds: { bright: 5, dim: 0 }, voids: ['invisible'] },
    },
    definition: { onTargeted: onTests('advantage') },
  },
  silence: {
    level: 2,
    school: 'illusion',
    classes: ['bard', 'cleric', 'ranger'],
    ritual: true,
    range: 120,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: TEN_MINUTES,
    area: { shape: 'sphere', size: 20 },
    lasting: {
      on: [],
      inside: {
        conditions: ['deafened'],
        modifiers: { mute: true, immune: ['thunder'] },
      },
    },
  },
  'spider-climb': {
    level: 2,
    school: 'transmutation',
    classes: ['sorcerer', 'warlock', 'wizard'],
    range: 'touch',
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: HOUR,
    targets: { more: 1 },
    effect: { modifiers: { speeds: { climb: 'walk' } } },
  },
  'spike-growth': {
    level: 2,
    school: 'transmutation',
    classes: ['druid', 'ranger'],
    range: 150,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: TEN_MINUTES,
    area: { shape: 'cylinder', size: 20, height: 5 },
    damage: [{ dice: '2d4', type: 'piercing' }],
    lasting: { on: ['enter', 'step'], terrain: { difficult: true } },
  },
  'spiritual-weapon': {
    level: 2,
    school: 'evocation',
    classes: ['cleric'],
    time: 'bonusAction',
    range: 60,
    components: { verbal: true, somatic: true },
    concentration: true,
    duration: MINUTE,
    attack: 'melee',
    damage: [{ dice: '1d8', more: '1d8', type: 'force', ability: true }],
    again: { cost: 'bonusAction' },
  },
  suggestion: {
    level: 2,
    school: 'enchantment',
    classes: ['bard', 'sorcerer', 'warlock', 'wizard'],
    range: 30,
    components: { verbal: true, material: {} },
    concentration: true,
    duration: hours(8),
    targets: { seen: true },
    save: { ability: 'wisdom' },
    effect: { conditions: ['charmed'], endsOn: ['takes-damage'] },
  },
  'warding-bond': {
    level: 2,
    school: 'abjuration',
    classes: ['cleric', 'paladin'],
    range: 'touch',
    components: { verbal: true, somatic: true, material: { cost: 50 * GP } },
    duration: HOUR,
    once: true,
    effect: { modifiers: { armorClass: 1, resistsAll: true } },
    definition: {
      onTest: {
        apply: (ctx, { id }) => {
          if (ctx.value.kind !== 'save') return;
          ctx.update((draft) => {
            draft.bonuses.push({ label: id, value: 1 });
          });
        },
      },
      onHurt: {
        apply: async (ctx, effect, combat) => {
          const { target, result } = ctx.value.pending.damage as Damage;
          const { types } = result as NonNullable<typeof result>;
          const by = effect.source as string;
          if (isTooFar(ctx, combat, target, by)) {
            combat.change(ctx, target, (value) =>
              endEffect(value, effect.id, by),
            );
            return;
          }
          const parts = types
            .filter(({ taken }) => taken > 0)
            .map(({ type, taken }) => ({ dice: `${taken}`, type }));
          valueOf(ctx, await combat.damage(ctx, { target: by, parts }));
          if (findCombatant(ctx.value, by).hitPoints.current > 0) return;
          combat.change(ctx, target, (value) =>
            endEffect(value, effect.id, by),
          );
        },
      },
      onTurnEnd: {
        apply: (ctx, { id, source }, combat) => {
          const bearer = ctx.value.turn.current as string;
          if (!isTooFar(ctx, combat, bearer, source as string)) return;
          combat.change(ctx, bearer, (value) => endEffect(value, id, source));
        },
      },
    },
  },
  web: {
    level: 2,
    school: 'conjuration',
    classes: ['sorcerer', 'wizard'],
    range: 60,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: HOUR,
    area: { shape: 'cube', size: 20 },
    save: { ability: 'dexterity' },
    effect: { conditions: ['restrained'] },
    undone: { skill: 'athletics', by: 'bearer' },
    lasting: {
      on: ['enter', 'start'],
      limit: 'turn',
      binds: true,
      terrain: { difficult: true, obscured: 'lightly' },
    },
  },
  'zone-of-truth': {
    level: 2,
    school: 'enchantment',
    classes: ['bard', 'cleric', 'paladin'],
    range: 60,
    components: { verbal: true, somatic: true },
    duration: TEN_MINUTES,
    area: { shape: 'sphere', size: 15 },
    save: { ability: 'charisma' },
    effect: {},
    lasting: { on: ['enter', 'start'], limit: 'turn', binds: true },
  },
} satisfies Entries;
