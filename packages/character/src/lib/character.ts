import { ABILITIES, abilityModifier, proficiencyBonus } from '@fdw-dnd5/core';
import type { Character, CharacterInput, ClassLevel } from './types.js';

export const MAX_LEVEL = 20;

/** The level of a character, all classes together. */
export function characterLevel({ classes }: Pick<Character, 'classes'>) {
  return classes.reduce((sum, { level }) => sum + level, 0);
}

function checkClass(
  { name, hitDie, level, rolls = {} }: ClassLevel,
  first: boolean,
): void {
  if (!Number.isInteger(level) || level < 1) {
    throw new Error(`Invalid level of ${name}: ${level}`);
  }
  for (const [at, roll] of Object.entries(rolls)) {
    // Level 1 of the first class gives the whole die.
    const rolled = Number(at) > (first ? 1 : 0) && Number(at) <= level;
    if (!rolled || !Number.isInteger(roll) || roll < 1 || roll > hitDie) {
      throw new Error(`Invalid hit die of ${name} at level ${at}: ${roll}`);
    }
  }
}

/** A character sheet, checked; throws on an impossible one. */
export function createCharacter({
  id,
  abilities,
  classes,
  saves = [],
  skills = {},
  size,
  senses,
  tools,
  languages,
  carrySizes,
  spellcasting,
  hitPointsPerLevel,
}: CharacterInput): Character {
  for (const ability of ABILITIES) abilityModifier(abilities[ability]);

  if (classes.length === 0) throw new Error(`"${id}" has no class`);
  if (new Set(classes.map(({ name }) => name)).size < classes.length) {
    throw new Error(`"${id}" has the same class twice`);
  }
  for (const taken of classes) checkClass(taken, taken === classes[0]);
  const level = characterLevel({ classes });
  if (level > MAX_LEVEL) {
    throw new Error(`"${id}" is above level ${MAX_LEVEL}: ${level}`);
  }

  for (const [sense, range] of Object.entries(senses ?? {})) {
    if (!Number.isInteger(range) || range < 0) {
      throw new Error(`Invalid ${sense} of "${id}": ${range}`);
    }
  }

  if (carrySizes !== undefined && !Number.isInteger(carrySizes)) {
    throw new Error(`Invalid carrying size of "${id}": ${carrySizes}`);
  }
  if (hitPointsPerLevel !== undefined && !Number.isInteger(hitPointsPerLevel)) {
    throw new Error(`Invalid hit points of "${id}": ${hitPointsPerLevel}`);
  }
  return {
    id,
    abilities: { ...abilities },
    proficiencyBonus: proficiencyBonus(level),
    saves: [...saves],
    skills: { ...skills },
    classes: classes.map((taken) => ({
      ...taken,
      ...(taken.rolls && { rolls: { ...taken.rolls } }),
    })),
    ...(size && { size }),
    ...(senses && { senses: { ...senses } }),
    ...(tools && { tools: [...tools] }),
    ...(languages && { languages: [...languages] }),
    ...(carrySizes !== undefined && { carrySizes }),
    ...(spellcasting && { spellcasting: structuredClone(spellcasting) }),
    ...(hitPointsPerLevel !== undefined && { hitPointsPerLevel }),
  };
}

/**
 * One more level, in a class it has or in a new one. `roll` is what its hit
 * die gave, instead of the fixed value.
 */
export function levelUp(
  character: Character,
  {
    name,
    hitDie,
    roll,
  }: Pick<ClassLevel, 'name' | 'hitDie'> & { roll?: number },
): Character {
  const known = character.classes.find((taken) => taken.name === name);
  if (known && known.hitDie !== hitDie) {
    throw new Error(`The hit die of ${name} is a d${known.hitDie}`);
  }
  const level = (known?.level ?? 0) + 1;
  const gained: ClassLevel = {
    ...(known ?? { name, hitDie }),
    level,
    ...(roll !== undefined && { rolls: { ...known?.rolls, [level]: roll } }),
  };
  const classes = known
    ? character.classes.map((taken) => (taken === known ? gained : taken))
    : [...character.classes, gained];
  // The rest of the character is kept, with the fields the game adds.
  return { ...character, ...createCharacter({ ...character, classes }) };
}

/**
 * The hit points of a character: the whole die at level 1, then what each die
 * gave, or its fixed value, half of it plus one. Each level gives at least one
 * hit point, before what a trait adds.
 */
export function maxHitPoints({
  abilities,
  classes,
  hitPointsPerLevel = 0,
}: Pick<Character, 'abilities' | 'classes' | 'hitPointsPerLevel'>): number {
  const constitution = abilityModifier(abilities.constitution);
  let total = hitPointsPerLevel * characterLevel({ classes });
  classes.forEach(({ hitDie, level, rolls = {} }, index) => {
    for (let at = 1; at <= level; at += 1) {
      const whole = index === 0 && at === 1;
      const die = whole ? hitDie : (rolls[at] ?? hitDie / 2 + 1);
      total += Math.max(1, die + constitution);
    }
  });
  return total;
}
