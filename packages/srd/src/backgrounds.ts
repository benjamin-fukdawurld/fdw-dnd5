import type { Background, Choice } from '@fdw-dnd5/character';
import type { Ability } from '@fdw-dnd5/core';
import type { Name } from './lib/types.js';
import { HOLY_SYMBOL, equipment, outfit } from './lib/starting.js';
import { toolsOf } from './tools.js';

/** 2 points in one ability and 1 in another, or 1 in each. */
const raise = (...from: Ability[]): Choice => ({
  id: 'abilities',
  kind: 'ability',
  count: 3,
  each: 2,
  from,
});

/** The backgrounds of the SRD, with the equipment they let start with. */
export const BACKGROUNDS = {
  acolyte: {
    id: 'acolyte',
    skills: ['insight', 'religion'],
    tools: ['calligraphers-supplies'],
    feats: [{ id: 'magic-initiate', picks: { 'spell-list': 'cleric' } }],
    choices: [
      raise('intelligence', 'wisdom', 'charisma'),
      equipment(
        outfit(
          8,
          { 'calligraphers-supplies': 1, book: 1, parchment: 10, robe: 1 },
          { choices: [HOLY_SYMBOL] },
        ),
        outfit(50),
      ),
    ],
  },
  criminal: {
    id: 'criminal',
    skills: ['sleight-of-hand', 'stealth'],
    tools: ['thieves-tools'],
    feats: [{ id: 'alert' }],
    choices: [
      raise('dexterity', 'constitution', 'intelligence'),
      equipment(
        outfit(16, {
          dagger: 2,
          'thieves-tools': 1,
          crowbar: 1,
          pouch: 2,
          'travelers-clothes': 1,
        }),
        outfit(50),
      ),
    ],
  },
  sage: {
    id: 'sage',
    skills: ['arcana', 'history'],
    tools: ['calligraphers-supplies'],
    feats: [{ id: 'magic-initiate', picks: { 'spell-list': 'wizard' } }],
    choices: [
      raise('constitution', 'intelligence', 'wisdom'),
      equipment(
        outfit(8, {
          quarterstaff: 1,
          'calligraphers-supplies': 1,
          book: 1,
          parchment: 8,
          robe: 1,
        }),
        outfit(50),
      ),
    ],
  },
  soldier: {
    id: 'soldier',
    skills: ['athletics', 'intimidation'],
    feats: [{ id: 'savage-attacker' }],
    choices: [
      raise('strength', 'dexterity', 'constitution'),
      { id: 'gaming-set', kind: 'tool', from: toolsOf('gaming-set') },
      equipment(
        outfit(
          14,
          {
            spear: 1,
            shortbow: 1,
            arrow: 20,
            'healers-kit': 1,
            quiver: 1,
            'travelers-clothes': 1,
          },
          { itemsPicked: ['background/soldier/gaming-set'] },
        ),
        outfit(50),
      ),
    ],
  },
} satisfies Record<string, Background>;

export type BackgroundId = keyof typeof BACKGROUNDS;

export const BACKGROUND_NAMES: Readonly<Record<BackgroundId, Name>> = {
  acolyte: { en: 'Acolyte', fr: 'Acolyte' },
  criminal: { en: 'Criminal', fr: 'Criminel' },
  sage: { en: 'Sage', fr: 'Sage' },
  soldier: { en: 'Soldier', fr: 'Soldat' },
};
