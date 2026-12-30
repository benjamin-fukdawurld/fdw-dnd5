import {
  createResource,
  type Recovery,
  type Resources,
} from '@fdw-dnd5/effects';

/** How a class gains its slots: `half` for the paladin and the ranger. */
export type CasterProgression = 'full' | 'half' | 'pact';

/** The level of a creature in a class that casts spells. */
export interface CasterLevel {
  progression: CasterProgression;
  level: number;
}

/** A sort of slot that a creature has. */
export interface SpellSlot {
  /** Its name, for `CastRequest.slot`. */
  resource: string;
  level: number;
  pact: boolean;
  left: number;
  max: number;
}

const MAX_LEVEL = 20;

/** By level of caster, then by level of slot. */
const SLOTS: readonly (readonly number[])[] = [
  [2],
  [3],
  [4, 2],
  [4, 3],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 2, 1, 1],
];

const PREFIX = { slot: 'spell-slot:', pact: 'pact-slot:' };

/** The name of the resource of a slot. */
export function slotName(
  level: number,
  { pact = false }: { pact?: boolean } = {},
): string {
  if (!Number.isInteger(level) || level < 1 || level > 9) {
    throw new Error(`Invalid slot level: ${level}`);
  }
  return `${pact ? PREFIX.pact : PREFIX.slot}${level}`;
}

function pactOf(level: number): { count: number; level: number } {
  const count = [1, 2, 11, 17].filter((from) => level >= from).length;
  return { count, level: Math.min(5, Math.ceil(level / 2)) };
}

function levelsIn(
  casters: readonly CasterLevel[],
  progression: CasterProgression,
): number {
  return casters
    .filter((caster) => caster.progression === progression)
    .reduce((sum, { level }) => sum + level, 0);
}

function checkLevel({ progression, level }: CasterLevel): void {
  if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL) {
    throw new Error(`Invalid level of a ${progression} caster: ${level}`);
  }
}

/**
 * The slots of a creature, as resources, from all its classes that cast
 * spells. Those of Pact Magic are apart, and come back with a short rest.
 */
export function spellSlots(casters: readonly CasterLevel[]): Resources {
  casters.forEach(checkLevel);
  const resources: Resources = {};
  const add = (name: string, max: number, on: Recovery['on']) => {
    resources[name] = createResource({
      max,
      recovers: [{ on, amount: 'all' }],
    });
  };

  const level =
    levelsIn(casters, 'full') + Math.ceil(levelsIn(casters, 'half') / 2);
  if (level > MAX_LEVEL) throw new Error(`Invalid level of caster: ${level}`);
  if (level > 0) {
    SLOTS[level - 1].forEach((count, index) =>
      add(slotName(index + 1), count, 'long-rest'),
    );
  }
  const warlock = levelsIn(casters, 'pact');
  if (warlock > 0) {
    const pact = pactOf(warlock);
    add(slotName(pact.level, { pact: true }), pact.count, 'short-rest');
  }
  return resources;
}

/**
 * The highest level of the spells that a class can prepare, for its own level
 * alone: a character with several classes may have higher slots.
 */
export function highestSpellLevel(caster: CasterLevel): number {
  checkLevel(caster);
  const { progression, level } = caster;
  if (progression === 'pact') return pactOf(level).level;
  return SLOTS[(progression === 'half' ? Math.ceil(level / 2) : level) - 1]
    .length;
}

/**
 * The slots of a creature, the lowest ones first; of one level, those of Pact
 * Magic first, which come back sooner. Those used up are there too.
 */
export function spellSlotsOf(resources: Readonly<Resources>): SpellSlot[] {
  return Object.entries(resources)
    .flatMap(([resource, { current, max }]): SpellSlot[] => {
      const pact = resource.startsWith(PREFIX.pact);
      if (!pact && !resource.startsWith(PREFIX.slot)) return [];
      const level = Number(resource.slice(resource.indexOf(':') + 1));
      return [{ resource, level, pact, left: current, max }];
    })
    .sort((a, b) => a.level - b.level || Number(b.pact) - Number(a.pact));
}
