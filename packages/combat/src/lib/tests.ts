import {
  abilityCheck,
  type SheetTest,
  type Situation,
} from '@fdw-dnd5/character';
import { createD20Test, d20Order } from '@fdw-dnd5/core';
import {
  conditionsOf,
  hasCondition,
  isIncapacitated,
  modifiersOf,
  sumModifiers,
  type Condition,
} from '@fdw-dnd5/effects';
import { armorClass, weaponAttack, type Weapon } from '@fdw-dnd5/equipment';
import { before, type MiddlewareConfig } from '@fdw-kit/pipeline';
import { statusOf } from './combatant.js';
import { ownSpeed } from './conditions.js';
import { coverBonus } from './cover.js';
import { canSee } from './senses.js';
import type {
  AttackRequest,
  CombatRefusal,
  CombatTest,
  Combatant,
  Side,
} from './types.js';

/** The source of the middlewares this package registers. */
export const COMBAT_RULES = '@fdw-dnd5/combat';

/** In feet: next to each other. */
export const ADJACENT = 5;

/** How far a melee weapon hits, in feet. */
export function weaponReach({ properties }: Weapon): number {
  return properties.includes('reach') ? 2 * ADJACENT : ADJACENT;
}

/**
 * Puts a test of the sheet in the fight, with the state of who rolls. `against`
 * is what a success avoids or ends.
 */
export function combatTest(
  combatant: Combatant,
  test: SheetTest,
  purpose: CombatTest['purpose'] = null,
  against: readonly Condition[] = [],
): CombatTest {
  return {
    ...test,
    roller: statusOf(combatant),
    target: null,
    weapon: null,
    purpose,
    against: [...against],
    witnesses: [],
    spent: [],
  };
}

/** A dexterity check with nothing to beat. */
export function initiativeTest(
  combatant: Combatant,
  situation: Situation = {},
): CombatTest {
  const test = abilityCheck(combatant.creature, 'dexterity', situation);
  return combatTest(combatant, test, 'initiative');
}

/**
 * Tied to no ability in the rules: it is given constitution, without its
 * modifier.
 */
export function deathSaveTest(combatant: Combatant): CombatTest {
  const test = createD20Test({
    kind: 'save',
    creature: combatant.creature.id,
    ability: 'constitution',
    difficulty: 10,
  });
  return combatTest(combatant, { ...test, skill: null }, 'death-save');
}

/** The armor class of the gear, with what the effects change. */
export function currentArmorClass({
  creature,
  gear,
  effects,
}: Pick<Combatant, 'creature' | 'gear' | 'effects'>): number {
  const bases = gear.armor
    ? []
    : modifiersOf(effects, 'armorBase').map((base) => ({
        ...gear,
        unarmored: { base, abilities: ['dexterity' as const] },
      }));
  const total =
    Math.max(
      ...[gear, ...bases].map((one) => armorClass(creature, one).total),
    ) +
    sumModifiers(effects, 'armorClass') +
    (gear.armor ? sumModifiers(effects, 'armored') : 0);
  return Math.max(total, ...modifiersOf(effects, 'armorMinimum'));
}

/** Whether water slows down a blow: not one that pierces, nor a swimmer. */
function isImpeded(attacker: Combatant, weapon: Weapon): boolean {
  return (
    ownSpeed(attacker, 'swim') === 0 &&
    weapon.damageType !== 'piercing' &&
    weapon.category !== 'unarmed'
  );
}

/**
 * The disadvantage of shooting, or casting, at an enemy next to oneself that
 * sees it and can act.
 */
export function crowding(
  shooter: Combatant,
  enemy: Combatant,
  distance: number,
  unseen: readonly Side[] = [],
): string[] {
  return distance <= ADJACENT &&
    !isIncapacitated(enemy) &&
    !unseen.includes('attacker') &&
    canSee(statusOf(enemy), statusOf(shooter), distance)
    ? ['enemy too close']
    : [];
}

/** The attack roll against the armor class of a target, at a distance. */
export function attackTest(
  attacker: Combatant,
  target: Combatant,
  weapon: Weapon,
  {
    distance,
    ability,
    cover,
    unseen = [],
    situation = {},
  }: Pick<
    AttackRequest,
    'distance' | 'ability' | 'cover' | 'unseen' | 'situation'
  >,
): CombatTest {
  const disadvantage = [...(situation.disadvantage ?? [])];
  let { automatic } = situation;
  const roller = statusOf(attacker);
  const aimed = statusOf(target);
  const far = weapon.ranged || distance > weaponReach(weapon);
  if (far) {
    if (weapon.range && distance > weapon.range.normal) {
      disadvantage.push('long range');
      if (attacker.underwater || target.underwater) automatic ??= 'failure';
    } else if (attacker.underwater || target.underwater) {
      disadvantage.push('underwater');
    }
    disadvantage.push(...crowding(attacker, target, distance, unseen));
  } else if (attacker.underwater && isImpeded(attacker, weapon)) {
    disadvantage.push('underwater');
  }
  const armorClass = situation.difficulty ?? currentArmorClass(target);
  const { creature, gear } = attacker;
  return {
    ...weaponAttack(creature, gear, weapon, {
      ...situation,
      difficulty:
        cover && cover !== 'total'
          ? armorClass + coverBonus(cover).value
          : armorClass,
      disadvantage,
      ...(automatic && { automatic }),
      ...(ability && { ability }),
    }),
    roller,
    target: { ...aimed, distance, ...(unseen.length > 0 && { unseen }) },
    purpose: null,
    against: [],
    witnesses: [],
    spent: [],
  };
}

interface Changes {
  advantage: string[];
  disadvantage: string[];
}

/** Returns whether any hit is critical. */
function attackChanges(
  { roller, target }: Readonly<CombatTest>,
  { advantage, disadvantage }: Changes,
): boolean {
  const unseen = target?.unseen ?? [];
  if (unseen.includes('target')) disadvantage.push('target unseen');
  if (unseen.includes('attacker')) advantage.push('unseen');
  const seesTarget = target && canSee(roller, target, target.distance);
  const isSeen = target && canSee(target, roller, target.distance);
  for (const { condition, source } of conditionsOf(roller)) {
    if (
      (condition === 'blinded' && !seesTarget) ||
      ['frightened', 'poisoned', 'prone', 'restrained'].includes(condition) ||
      (condition === 'grappled' && source !== target?.id)
    ) {
      disadvantage.push(condition);
    }
    if (condition === 'invisible' && !isSeen) advantage.push(condition);
  }
  if (!target) return false;

  const close = target.distance <= ADJACENT;
  for (const { condition } of conditionsOf(target)) {
    const label = `target ${condition}`;
    if (
      (condition === 'blinded' && !isSeen) ||
      [
        'paralyzed',
        'petrified',
        'restrained',
        'stunned',
        'unconscious',
      ].includes(condition) ||
      (condition === 'prone' && close)
    ) {
      advantage.push(label);
    } else if (
      condition === 'prone' ||
      (condition === 'invisible' && !seesTarget)
    ) {
      disadvantage.push(label);
    }
  }
  if (target.dodging && isSeen && !unseen.includes('attacker'))
    disadvantage.push('target dodging');
  return close && hasCondition(target, 'paralyzed', 'unconscious');
}

function checkChanges(
  { roller, purpose }: Readonly<CombatTest>,
  { advantage, disadvantage }: Changes,
): void {
  for (const { condition } of conditionsOf(roller)) {
    if (condition === 'frightened' || condition === 'poisoned') {
      disadvantage.push(condition);
    }
  }
  if (purpose !== 'initiative') return;
  if (isIncapacitated(roller)) disadvantage.push('incapacitated');
  if (hasCondition(roller, 'invisible')) advantage.push('invisible');
}

/** Returns whether the save fails without a roll. */
function saveChanges(
  { roller, ability }: Readonly<CombatTest>,
  { advantage, disadvantage }: Changes,
): boolean {
  if (ability !== 'strength' && ability !== 'dexterity') return false;
  if (ability === 'dexterity') {
    if (hasCondition(roller, 'restrained')) disadvantage.push('restrained');
    if (roller.dodging) advantage.push('dodging');
  }
  return hasCondition(
    roller,
    'paralyzed',
    'petrified',
    'stunned',
    'unconscious',
  );
}

/**
 * What the conditions, exhaustion and the Dodge action do to a test, as a
 * middleware of the d20 pipeline. They are read in the test itself.
 */
export function conditionsEffect(): MiddlewareConfig<
  CombatTest,
  CombatRefusal
> {
  return {
    label: 'Conditions',
    source: COMBAT_RULES,
    order: before(d20Order.roll),
    middleware: async (ctx) => {
      const test = ctx.value;
      const changes: Changes = { advantage: [], disadvantage: [] };
      let alwaysCritical = false;
      let fails = false;
      if (test.kind === 'attack') {
        alwaysCritical = attackChanges(test, changes);
      } else if (test.kind === 'check') {
        checkChanges(test, changes);
      } else {
        fails = saveChanges(test, changes);
      }

      ctx.update((draft) => {
        draft.advantage.push(...changes.advantage);
        draft.disadvantage.push(...changes.disadvantage);
        if (test.roller.exhaustion > 0) {
          draft.bonuses.push({
            label: 'exhaustion',
            value: -2 * test.roller.exhaustion,
          });
        }
        // Any hit is then critical; it still has to hit.
        if (alwaysCritical) draft.criticalFrom = 1;
        if (fails) draft.automatic ??= 'failure';
      });
      await ctx.next();
    },
  };
}
