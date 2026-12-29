import type { Ability } from '@fdw-dnd5/core';

/** The skills, and the ability each one usually goes with. */
export const SKILLS = {
  acrobatics: 'dexterity',
  'animal-handling': 'wisdom',
  arcana: 'intelligence',
  athletics: 'strength',
  deception: 'charisma',
  history: 'intelligence',
  insight: 'wisdom',
  intimidation: 'charisma',
  investigation: 'intelligence',
  medicine: 'wisdom',
  nature: 'intelligence',
  perception: 'wisdom',
  performance: 'charisma',
  persuasion: 'charisma',
  religion: 'intelligence',
  'sleight-of-hand': 'dexterity',
  stealth: 'dexterity',
  survival: 'wisdom',
} as const satisfies Record<string, Ability>;

export type Skill = keyof typeof SKILLS;

/** Expertise counts the proficiency bonus twice. */
export type SkillTraining = 'proficient' | 'expert';
