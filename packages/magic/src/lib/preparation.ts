import type { Spellcasting } from '@fdw-dnd5/character';
import type { Spells } from './types.js';

/** What makes a list of prepared spells impossible. */
export type PreparationIssue =
  | { code: 'too-many'; count: number; max: number }
  /** More were changed than the class allows at once. */
  | { code: 'too-many-changes'; count: number; max: number }
  | { code: 'twice'; spell: string }
  | { code: 'cantrip'; spell: string }
  /** On the list of none of its classes. */
  | { code: 'not-on-list'; spell: string }
  | { code: 'not-in-book'; spell: string }
  | { code: 'too-high'; spell: string; max: number };

/** What the class allows. */
export interface PreparationLimits {
  spells: Spells;
  /** How many it prepares. */
  count: number;
  /** See `highestSpellLevel`. */
  highest: number;
  /** How many it may replace at once; all of them by default. */
  changes?: number;
  /** The class whose list it chooses from; the id of the source by default. */
  list?: string;
}

/** A spell of a catalog; throws on an unknown id. */
export function findSpell(spells: Spells, id: string) {
  if (!Object.hasOwn(spells, id)) throw new Error(`Unknown spell: "${id}"`);
  return spells[id];
}

/**
 * What is wrong with the spells of level 1 and more that a caster wants to
 * prepare; nothing if the list may take the place of `prepared`. When it may
 * change, at a long rest or a new level, is up to the game.
 */
export function preparationIssues(
  source: Spellcasting,
  wanted: readonly string[],
  {
    spells,
    count,
    highest,
    changes = Infinity,
    list = source.id,
  }: PreparationLimits,
): PreparationIssue[] {
  const issues: PreparationIssue[] = [];
  if (wanted.length > count) {
    issues.push({ code: 'too-many', count: wanted.length, max: count });
  }
  const dropped = source.prepared.filter((id) => !wanted.includes(id)).length;
  if (dropped > changes) {
    issues.push({ code: 'too-many-changes', count: dropped, max: changes });
  }
  wanted.forEach((id, index) => {
    const { level, classes } = findSpell(spells, id);
    if (wanted.indexOf(id) !== index) issues.push({ code: 'twice', spell: id });
    if (level === 0) issues.push({ code: 'cantrip', spell: id });
    if (!classes.includes(list))
      issues.push({ code: 'not-on-list', spell: id });
    if (source.book && !source.book.includes(id)) {
      issues.push({ code: 'not-in-book', spell: id });
    }
    if (level > highest) {
      issues.push({ code: 'too-high', spell: id, max: highest });
    }
  });
  return issues;
}
