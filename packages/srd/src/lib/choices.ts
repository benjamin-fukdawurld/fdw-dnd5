import type { Choice } from '@fdw-dnd5/character';

/** The spellcasting ability of what a feat or a species teaches, by its id. */
export const spellcastingAbility = (id: string) =>
  ({
    id: 'spellcasting-ability',
    kind: 'option',
    options: {
      intelligence: { spells: { id, ability: 'intelligence' } },
      wisdom: { spells: { id, ability: 'wisdom' } },
      charisma: { spells: { id, ability: 'charisma' } },
    },
  }) as const satisfies Choice;
