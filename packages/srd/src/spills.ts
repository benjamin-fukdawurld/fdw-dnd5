import { valueOf, type Context, type Result } from '@fdw-dnd5/combat';
import {
  areaIn,
  distanceToPoint,
  squaresIn,
  type AreaDefinition,
  type Origin,
  type Space,
  type SpaceState,
  type Zone,
} from '@fdw-dnd5/space';
import { crossSpill } from './gear.js';

/** What is spread on the ground from its bag or its flask. */
export type SpillId = 'ball-bearings' | 'caltrops' | 'oil';

/** The side of the square it covers, and how far it may go, in feet. */
const SPREADS: Readonly<Record<SpillId, { size: number; within: number }>> = {
  'ball-bearings': { size: 10, within: 10 },
  caltrops: { size: 5, within: 5 },
  oil: { size: 5, within: 5 },
};

const BURNING_ROUNDS = 2;

/**
 * What covers the ground, for `Areas.register`. The oil does nothing before it
 * burns.
 */
export const SPILLS: readonly AreaDefinition[] = (
  [
    { id: 'ball-bearings', on: ['enter'] },
    { id: 'caltrops', on: ['enter'] },
    { id: 'burning-oil', on: ['enter', 'end'] },
  ] as const
).map(({ id: spill, on }) => ({
  id: spill,
  on,
  // It counts once per turn by itself.
  affect: async (ctx, { key: area }, id, combat) => {
    valueOf(ctx, await crossSpill(combat, ctx, id, spill, { area }));
  },
}));

/**
 * Covers a square of the map, around a point, with the Utilize action. Gives the
 * key of the area. Your game takes the item out of the inventory.
 */
export function spill<C extends SpaceState>(
  { combat, areas }: Space<C>,
  ctx: Context<C>,
  id: string,
  what: SpillId,
  origin: Origin['origin'],
): Promise<Result<string>> {
  return combat.action(ctx, `Spill: ${what}`, async (child) => {
    const { size, within: max } = SPREADS[what];
    const zone: Zone = { shape: 'square', size, origin };
    const distance = Math.max(
      0,
      ...squaresIn(child.value, zone).map(({ x, y }) =>
        distanceToPoint(child.value, id, { x: x + 0.5, y: y + 0.5 }),
      ),
    );
    if (distance > max) {
      child.refuse({ code: 'combat.out-of-range', detail: { distance, max } });
    }
    valueOf(child, await combat.utilize(child, id));
    return areas.add(child, { id: what, zone, source: id });
  });
}

/**
 * Lights the oil of an area: it burns until the end of this turn, two rounds
 * later. Gives the key of the fire. What lights it is up to the game.
 */
export function lightOil<C extends SpaceState>(
  { areas }: Space<C>,
  ctx: Context<C>,
  key: string,
): string {
  const { id, zone, source } = areaIn(ctx.value, key);
  if (id !== 'oil') throw new Error(`"${key}" is no oil`);
  const { current, round } = ctx.value.turn;
  areas.end(ctx, key);
  return areas.add(ctx, {
    id: 'burning-oil',
    zone,
    source,
    until: {
      id: current as string,
      round: round + BURNING_ROUNDS,
      phase: 'end',
    },
  });
}
