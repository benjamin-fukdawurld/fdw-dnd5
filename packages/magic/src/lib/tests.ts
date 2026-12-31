import {
  abilityBonus,
  characterLevel,
  type ClassLevel,
  type Creature,
  type Spellcasting,
} from '@fdw-dnd5/character';
import {
  combatTest,
  coverBonus,
  crowding,
  currentArmorClass,
  statusOf,
  strikeDifficulty,
  type CombatTest,
  type Combatant,
  type SpellMark,
  type SpellTarget,
} from '@fdw-dnd5/combat';
import { createD20Test, type Ability, type Bonus } from '@fdw-dnd5/core';

/** What a target must beat to resist the spells of a creature. */
export function spellDifficulty(creature: Creature, ability: Ability): number {
  return strikeDifficulty(creature, ability);
}

/** What a creature adds to the attack rolls of its spells. */
export function spellAttackBonuses(
  creature: Creature,
  ability: Ability,
): Bonus[] {
  return [
    abilityBonus(creature, ability),
    { label: 'proficiency', value: creature.proficiencyBonus },
  ];
}

/**
 * How many times the cantrips of a creature have grown: at levels 5, 11 and
 * 17, whatever its classes.
 */
export function cantripGrowth(
  creature: Creature,
  source?: Pick<Spellcasting, 'level'>,
): number {
  const reached = casterLevel(creature, source);
  return [5, 11, 17].filter((from) => reached >= from).length;
}

/** The level that the cantrips of a creature count. */
export function casterLevel(
  creature: Creature,
  { level = 1 }: Pick<Spellcasting, 'level'> = {},
): number {
  const { classes } = creature as Creature & { classes?: ClassLevel[] };
  return classes ? characterLevel({ classes }) : level;
}

/** The attack roll of a spell, against the armor class of its target. */
export function spellAttackTest(
  caster: Combatant,
  target: Combatant,
  {
    kind,
    ability,
    spell,
    distance,
    cover,
    unseen,
    situation = {},
  }: Omit<SpellTarget, 'id'> & {
    kind: 'melee' | 'ranged';
    ability: Ability;
    spell: SpellMark;
    distance: number;
  },
): CombatTest {
  const covered = cover && cover !== 'total' ? coverBonus(cover).value : 0;
  const test = createD20Test({
    ...situation,
    kind: 'attack',
    creature: caster.creature.id,
    ability,
    difficulty: currentArmorClass(target) + covered,
    bonuses: [
      ...spellAttackBonuses(caster.creature, ability),
      ...(situation.bonuses ?? []),
    ],
    disadvantage: [
      ...(situation.disadvantage ?? []),
      ...(kind === 'ranged' ? crowding(caster, target, distance, unseen) : []),
    ],
  });
  return {
    ...combatTest(caster, { ...test, skill: null }),
    target: {
      ...statusOf(target),
      distance,
      ...(unseen?.length && { unseen }),
    },
    spell,
    melee: kind === 'melee',
  };
}
