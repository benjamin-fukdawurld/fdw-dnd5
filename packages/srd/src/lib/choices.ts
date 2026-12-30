import type { Choice } from '@fdw-dnd5/character';

/** The spellcasting ability of what a feat or a species teaches. */
export const SPELLCASTING_ABILITY = {
  id: 'spellcasting-ability',
  kind: 'option',
  options: { intelligence: {}, wisdom: {}, charisma: {} },
} as const satisfies Choice;
