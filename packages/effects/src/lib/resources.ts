import { parseDice, rollDice, type Roller } from '@fdw-tgk/dice';
import { eventsWithin } from './effects.js';
import type { Recovery, Resource, Resources } from './types.js';

/** Held or not; it rerolls one die just thrown. */
export const HEROIC_INSPIRATION = 'heroic-inspiration';

function checkCount(name: string, value: number, min = 0): void {
  if (!Number.isInteger(value) || value < min) {
    throw new Error(`Invalid ${name}: ${value}`);
  }
}

/** A resource, full unless told otherwise, checked. */
export function createResource({
  max,
  current = max,
  recovers = [],
}: Pick<Resource, 'max'> & Partial<Resource>): Resource {
  checkCount('maximum', max);
  checkCount('count', current);
  if (current > max) throw new Error(`Invalid count: ${current} of ${max}`);
  for (const { amount, recharge } of recovers) {
    if (typeof amount === 'number') checkCount('recovery', amount, 1);
    else if (amount !== 'all') parseDice(amount);
    if (recharge !== undefined && ![2, 3, 4, 5, 6].includes(recharge)) {
      throw new Error(`Invalid recharge: ${recharge}`);
    }
  }
  return { current, max, recovers };
}

/** What is left of a resource; 0 for one that the creature does not have. */
export function resourceLeft(
  resources: Readonly<Resources>,
  name: string,
): number {
  return Object.hasOwn(resources, name) ? resources[name].current : 0;
}

/** Spends a resource; throws when there is not enough of it. */
export function spendResource(
  resources: Resources,
  name: string,
  amount = 1,
): Resources {
  checkCount('amount', amount, 1);
  const left = resourceLeft(resources, name);
  if (left < amount) {
    throw new Error(`Not enough of "${name}": ${left} of ${amount}`);
  }
  return {
    ...resources,
    [name]: { ...resources[name], current: left - amount },
  };
}

function recovered(
  { current, max }: Resource,
  { amount, recharge }: Recovery,
  roller: Roller,
): number {
  if (current >= max) return current;
  if (recharge !== undefined && rollDice('1d6', roller).total < recharge) {
    return current;
  }
  if (amount === 'all') return max;
  const gained =
    typeof amount === 'number' ? amount : rollDice(amount, roller).total;
  return Math.min(max, current + Math.max(0, gained));
}

/**
 * Gives back what an event does; a long rest also gives what a short one does.
 * No die is thrown for a resource that is full.
 */
export function recoverResources(
  resources: Resources,
  event: Recovery['on'],
  roller: Roller,
): Resources {
  const events = eventsWithin(event);
  let result = resources;
  for (const [name, resource] of Object.entries(resources)) {
    const current = resource.recovers
      .filter(({ on }) => events.includes(on))
      .reduce(
        (count, recovery) =>
          recovered({ ...resource, current: count }, recovery, roller),
        resource.current,
      );
    if (current !== resource.current) {
      result = { ...result, [name]: { ...resource, current } };
    }
  }
  return result;
}

/** Gives Heroic Inspiration; a creature never holds more than one. */
export function inspire(resources: Resources): Resources {
  return { ...resources, [HEROIC_INSPIRATION]: createResource({ max: 1 }) };
}
