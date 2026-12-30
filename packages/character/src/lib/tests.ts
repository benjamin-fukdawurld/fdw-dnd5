import {
  abilityModifier,
  createD20Test,
  type Ability,
  type Bonus,
  type D20Kind,
} from '@fdw-dnd5/core';
import { SKILLS, type Skill } from './skills.js';
import type { Creature, SheetTest, Situation } from './types.js';

/** What an ability adds to a roll, named after it. */
export function abilityBonus(
  { abilities }: Pick<Creature, 'abilities'>,
  ability: Ability,
): Bonus {
  return { label: ability, value: abilityModifier(abilities[ability]) };
}

function sheetTest(
  { id }: Creature,
  test: { kind: D20Kind; ability: Ability; skill: Skill | null },
  bonuses: Bonus[],
  situation: Situation,
): SheetTest {
  return {
    ...createD20Test({
      ...situation,
      kind: test.kind,
      creature: id,
      ability: test.ability,
      bonuses: [...bonuses, ...(situation.bonuses ?? [])],
    }),
    skill: test.skill,
  };
}

/** A check of an ability alone. */
export function abilityCheck(
  creature: Creature,
  ability: Ability,
  situation: Situation = {},
): SheetTest {
  return sheetTest(
    creature,
    { kind: 'check', ability, skill: null },
    [abilityBonus(creature, ability)],
    situation,
  );
}

function skillBonuses(
  creature: Creature,
  skill: Skill,
  ability: Ability,
): Bonus[] {
  const bonuses = [abilityBonus(creature, ability)];
  const training = creature.skills[skill];
  if (training === 'proficient') {
    bonuses.push({ label: 'proficiency', value: creature.proficiencyBonus });
  } else if (training === 'expert') {
    bonuses.push({ label: 'expertise', value: creature.proficiencyBonus * 2 });
  }
  return bonuses;
}

/**
 * A check with a skill. `ability` replaces the usual one, as strength does to
 * intimidate by breaking a chair.
 */
export function skillCheck(
  creature: Creature,
  skill: Skill,
  {
    ability = SKILLS[skill],
    ...situation
  }: Situation & { ability?: Ability } = {},
): SheetTest {
  return sheetTest(
    creature,
    { kind: 'check', ability, skill },
    skillBonuses(creature, skill, ability),
    situation,
  );
}

/**
 * A check with a tool, and with a skill if one goes with it. The proficiency
 * counts once, whether it is with the tool or with the skill; with both, the
 * check has advantage.
 */
export function toolCheck(
  creature: Creature,
  tool: { id: string; ability: Ability },
  {
    ability = tool.ability,
    skill = null,
    ...situation
  }: Situation & { ability?: Ability; skill?: Skill | null } = {},
): SheetTest {
  const trained = creature.tools?.includes(tool.id) ?? false;
  const skilled = skill !== null && creature.skills[skill] !== undefined;
  const bonuses = skilled
    ? skillBonuses(creature, skill, ability)
    : [abilityBonus(creature, ability)];
  if (trained && !skilled) {
    bonuses.push({ label: 'proficiency', value: creature.proficiencyBonus });
  }
  const advantage = [
    ...(situation.advantage ?? []),
    ...(trained && skilled ? [tool.id] : []),
  ];
  return {
    ...sheetTest(creature, { kind: 'check', ability, skill }, bonuses, {
      ...situation,
      advantage,
    }),
    tool: tool.id,
  };
}

export function savingThrow(
  creature: Creature,
  ability: Ability,
  situation: Situation = {},
): SheetTest {
  const bonuses = [abilityBonus(creature, ability)];
  if (creature.saves.includes(ability)) {
    bonuses.push({ label: 'proficiency', value: creature.proficiencyBonus });
  }
  return sheetTest(
    creature,
    { kind: 'save', ability, skill: null },
    bonuses,
    situation,
  );
}

/** What a skill gives without a roll; advantage is worth 5. */
export function passiveScore(
  creature: Creature,
  skill: Skill,
  mode: 'normal' | 'advantage' | 'disadvantage' = 'normal',
): number {
  const base = { normal: 10, advantage: 15, disadvantage: 5 }[mode];
  return skillBonuses(creature, skill, SKILLS[skill]).reduce(
    (sum, { value }) => sum + value,
    base,
  );
}
