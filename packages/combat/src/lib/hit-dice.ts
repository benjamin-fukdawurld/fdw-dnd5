import {
  createResource,
  type Recovery,
  type Resources,
} from '@fdw-dnd5/effects';

const PREFIX = 'hit-dice:d';

/** What asks whether to spend a hit die, in the questions. */
export const HIT_DICE = 'hit-dice';

const RECOVERS: Recovery[] = [{ on: 'long-rest', amount: 'all' }];

/**
 * The hit dice of a creature, as resources: how many it has, by number of
 * faces. `combatantOf` gives those of a character.
 */
export function hitDice(counts: Readonly<Record<number, number>>): Resources {
  return Object.fromEntries(
    Object.entries(counts).map(([faces, max]) => {
      if (!Number.isInteger(Number(faces)) || Number(faces) < 2) {
        throw new Error(`Invalid hit die: d${faces}`);
      }
      return [
        `${PREFIX}${faces}`,
        createResource({ max, recovers: [...RECOVERS] }),
      ];
    }),
  );
}

/** The hit dice of all the classes, those of the same faces together. */
export function hitDiceOf(
  classes: readonly { hitDie: number; level: number }[],
): Resources {
  const counts: Record<number, number> = {};
  for (const { hitDie, level } of classes) {
    counts[hitDie] = (counts[hitDie] ?? 0) + level;
  }
  return hitDice(counts);
}

/** The hit dice not spent yet, the largest first. */
export function hitDiceLeft(
  resources: Readonly<Resources>,
): { resource: string; faces: number; left: number }[] {
  return Object.entries(resources)
    .filter(([name, { current }]) => name.startsWith(PREFIX) && current > 0)
    .map(([resource, { current }]) => ({
      resource,
      faces: Number(resource.slice(PREFIX.length)),
      left: current,
    }))
    .sort((a, b) => b.faces - a.faces);
}
