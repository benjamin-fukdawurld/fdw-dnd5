import type { Background, Choice } from '@fdw-dnd5/character';
import type { Ability } from '@fdw-dnd5/core';
import type { Name } from './lib/types.js';
import { toolsOf } from './tools.js';

/** 2 points in one ability and 1 in another, or 1 in each. */
const raise = (...from: Ability[]): Choice => ({
  id: 'abilities',
  kind: 'ability',
  count: 3,
  each: 2,
  from,
});

/** The backgrounds of the SRD, without their equipment. */
export const BACKGROUNDS = {
  acolyte: {
    id: 'acolyte',
    skills: ['insight', 'religion'],
    tools: ['calligraphers-supplies'],
    feats: [{ id: 'magic-initiate', picks: { 'spell-list': 'cleric' } }],
    choices: [raise('intelligence', 'wisdom', 'charisma')],
  },
  criminal: {
    id: 'criminal',
    skills: ['sleight-of-hand', 'stealth'],
    tools: ['thieves-tools'],
    feats: [{ id: 'alert' }],
    choices: [raise('dexterity', 'constitution', 'intelligence')],
  },
  sage: {
    id: 'sage',
    skills: ['arcana', 'history'],
    tools: ['calligraphers-supplies'],
    feats: [{ id: 'magic-initiate', picks: { 'spell-list': 'wizard' } }],
    choices: [raise('constitution', 'intelligence', 'wisdom')],
  },
  soldier: {
    id: 'soldier',
    skills: ['athletics', 'intimidation'],
    feats: [{ id: 'savage-attacker' }],
    choices: [
      raise('strength', 'dexterity', 'constitution'),
      { id: 'gaming-set', kind: 'tool', from: toolsOf('gaming-set') },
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
