import { ABILITIES, abilityModifier, proficiencyBonus } from '@fdw-dnd5/core';
import type { Character, CharacterInput, ClassLevel } from './types.js';

const MAX_LEVEL = 20;

/** The level of a character, all classes together. */
export function characterLevel({ classes }: Pick<Character, 'classes'>) {
  return classes.reduce((sum, { level }) => sum + level, 0);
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
}: CharacterInput): Character {
  for (const ability of ABILITIES) abilityModifier(abilities[ability]);

  if (classes.length === 0) throw new Error(`"${id}" has no class`);
  if (new Set(classes.map(({ name }) => name)).size < classes.length) {
    throw new Error(`"${id}" has the same class twice`);
  }
  for (const { name, level } of classes) {
    if (!Number.isInteger(level) || level < 1) {
      throw new Error(`Invalid level of ${name}: ${level}`);
    }
  }
  const level = characterLevel({ classes });
  if (level > MAX_LEVEL) {
    throw new Error(`"${id}" is above level ${MAX_LEVEL}: ${level}`);
  }

  for (const [sense, range] of Object.entries(senses ?? {})) {
    if (!Number.isInteger(range) || range < 0) {
      throw new Error(`Invalid ${sense} of "${id}": ${range}`);
    }
  }

  return {
    id,
    abilities: { ...abilities },
    proficiencyBonus: proficiencyBonus(level),
    saves: [...saves],
    skills: { ...skills },
    classes: classes.map((taken) => ({ ...taken })),
    ...(size && { size }),
    ...(senses && { senses: { ...senses } }),
  };
}

/** One more level, in a class it has or in a new one. */
export function levelUp(
  character: Character,
  { name, hitDie }: Pick<ClassLevel, 'name' | 'hitDie'>,
): Character {
  const known = character.classes.find((taken) => taken.name === name);
  if (known && known.hitDie !== hitDie) {
    throw new Error(`The hit die of ${name} is a d${known.hitDie}`);
  }
  const classes = known
    ? character.classes.map((taken) =>
        taken === known ? { ...taken, level: taken.level + 1 } : taken,
      )
    : [...character.classes, { name, hitDie, level: 1 }];
  // The rest of the character is kept, with the fields the game adds.
  return { ...character, ...createCharacter({ ...character, classes }) };
}

/**
 * The hit points of a character that takes the fixed value of its hit dice:
 * the whole die at level 1, half of it plus one afterwards. Each level gives
 * at least one hit point.
 */
export function maxHitPoints({
  abilities,
  classes,
}: Pick<Character, 'abilities' | 'classes'>): number {
  const constitution = abilityModifier(abilities.constitution);
  return classes.reduce((sum, { hitDie, level }, index) => {
    const fixed = Math.max(1, hitDie / 2 + 1 + constitution);
    const first = Math.max(1, hitDie + constitution);
    return sum + (index === 0 ? first + (level - 1) * fixed : level * fixed);
  }, 0);
}
