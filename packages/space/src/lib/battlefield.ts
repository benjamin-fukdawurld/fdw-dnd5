import { SIZES, sizeOf, type Creature, type Size } from '@fdw-dnd5/character';
import { findCombatant, formOf, ridersOf } from '@fdw-dnd5/combat';
import {
  areaCells,
  areaDistance,
  cellKey,
  isInside,
  tileAt,
  type Area,
  type Cell,
} from '@fdw-tgk/grid';
import type {
  Battlefield,
  LastingArea,
  Place,
  SpaceState,
  Terrain,
  Token,
} from './types.js';

/** The side of a square, in feet. */
export const SQUARE = 5;

const MAX_TINY = 4;

/** What the rules read of the state. */
export type OnMap = Pick<SpaceState, 'combatants' | 'space'>;

/** A map, with the creatures on it. */
export function createBattlefield({
  grid,
  tokens = {},
  ambient = 'bright',
  lights = {},
  ceiling,
}: Pick<Battlefield, 'grid'> &
  Partial<Pick<Battlefield, 'ambient' | 'ceiling' | 'lights'>> & {
    tokens?: Record<string, Place & Partial<Pick<Token, 'side'>>>;
  }): Battlefield {
  return {
    grid,
    ambient,
    lights,
    areas: {},
    ...(ceiling !== undefined && { ceiling }),
    tokens: Object.fromEntries(
      Object.entries(tokens).map(
        ([id, { x, y, elevation = 0, side = null }]) => {
          checkElevation(elevation);
          return [id, { x, y, elevation, side }];
        },
      ),
    ),
  };
}

export function checkElevation(elevation: number): void {
  if (!Number.isInteger(elevation / SQUARE) || elevation < 0) {
    throw new Error(`Invalid elevation: ${elevation}`);
  }
}

/** How many squares wide the space of a creature is. */
export function squaresOf(creature: Pick<Creature, 'size'>): number {
  return Math.max(1, SIZES.indexOf(sizeOf(creature)) - 1);
}

/** Where a creature is: on its mount, if it rides. */
export function tokenOf({ combatants, space }: OnMap, id: string): Token {
  const { riding } = findCombatant({ combatants }, id);
  const { tokens } = space;
  for (const key of [id, riding?.mount ?? id]) {
    if (!Object.hasOwn(tokens, key))
      throw new Error(`"${key}" is not on the map`);
  }
  return { ...tokens[riding?.mount ?? id], side: tokens[id].side };
}

/** The squares of a creature, or those it would have elsewhere. */
export function areaOf(state: OnMap, id: string, at?: Cell): Area {
  const { x, y } = at ?? tokenOf(state, id);
  return { x, y, size: squaresOf(bodyOf(state, id)) };
}

/** Whose space it is: the mount of a rider. */
function bodyOf({ combatants }: OnMap, id: string): Creature {
  const { riding } = findCombatant({ combatants }, id);
  return formOf(findCombatant({ combatants }, riding?.mount ?? id));
}

/** Whether two creatures share a space for good: a mount and its riders. */
export function isTogether(
  { combatants }: OnMap,
  a: string,
  b: string,
): boolean {
  const mount = (id: string) =>
    findCombatant({ combatants }, id).riding?.mount ?? id;
  return mount(a) === mount(b);
}

export function isAlly({ space: { tokens } }: OnMap, a: string, b: string) {
  return tokens[a].side !== null && tokens[a].side === tokens[b].side;
}

/** The living creatures on the map, but one. */
export function othersOn({ combatants, space }: OnMap, id?: string): string[] {
  return Object.keys(space.tokens).filter(
    (other) => other !== id && combatants[other] && !combatants[other].dead,
  );
}

/** From the floor of the space of a creature to its top, in feet. */
export function heightsOf(
  state: OnMap,
  id: string,
  { elevation }: { elevation: number } = tokenOf(state, id),
): { low: number; high: number } {
  const tall = squaresOf(bodyOf(state, id)) * SQUARE;
  return { low: elevation, high: elevation + tall };
}

/**
 * The distance between two creatures, in feet, counted in squares by the
 * shortest way, diagonals and heights included; 5 when they are side by side.
 * `at` puts the first one elsewhere.
 */
export function distanceBetween(
  state: OnMap,
  a: string,
  b: string,
  at: Place = tokenOf(state, a),
): number {
  const { elevation = 0 } = at;
  const one = heightsOf(state, a, { elevation });
  const two = heightsOf(state, b);
  return Math.max(
    0,
    areaDistance(areaOf(state, a, at), areaOf(state, b)) * SQUARE,
    // Between the closest levels, as between the closest squares.
    two.low - one.high + SQUARE,
    one.low - two.high + SQUARE,
  );
}

/** How a creature fits somewhere. */
export interface Fit {
  /** Through what is made for one size smaller: a difficult terrain. */
  narrow: boolean;
  /** The parts of its space that are free, when a wall takes some of it. */
  parts: Cell[] | null;
}

/** Whether a creature of a size fits in a place; `null` if it does not. */
export function fitAt(
  { grid, areas }: Pick<Battlefield, 'grid' | 'areas'>,
  size: Size,
  { x, y }: Cell,
): Fit | null {
  const rank = SIZES.indexOf(size);
  /** How much too large it is for the openings; `Infinity` for a wall. */
  const excess = (area: Area, as: number) =>
    Math.max(
      0,
      ...areaCells(area).map((cell) => {
        const tile = tileAt(grid, cell);
        if (tile?.solid || isWalled({ areas }, cell)) return Infinity;
        return tile?.opening ? as - SIZES.indexOf(tile.opening) : 0;
      }),
    );

  const width = squaresOf({ size });
  // It is all on the map, even squeezed.
  const last = { x: x + width - 1, y: y + width - 1 };
  if (!isInside(grid, { x, y }) || !isInside(grid, last)) return null;
  const whole = excess({ x, y, size: width }, rank);
  if (whole <= 1) return { narrow: whole === 1, parts: null };
  if (width === 1) return null;
  const parts = areaCells({ x, y, size: 2 }).filter(
    (corner) => excess({ ...corner, size: width - 1 }, rank - 1) === 0,
  );
  const [first, second] = parts;
  // Two parts that only touch by a corner are not one way through.
  const split =
    parts.length === 2 && first.x !== second.x && first.y !== second.y;
  return parts.length === 0 || split ? null : { narrow: true, parts };
}

/** Whose space a creature would share in a place, and may not stay in. */
export function occupantsAt(state: OnMap, id: string, at: Place): string[] {
  const { combatants } = state;
  const found = othersOn(state, id).filter(
    (other) =>
      !isTogether(state, id, other) &&
      distanceBetween(state, id, other, at) === 0,
  );
  const isTiny = (who: string) =>
    sizeOf(formOf(findCombatant({ combatants }, who))) === 'tiny';
  if (!isTiny(id)) return found;
  // Four tiny creatures each have their own part of a square.
  const tiny = found.filter(isTiny);
  return tiny.length < MAX_TINY
    ? found.filter((other) => !isTiny(other))
    : found;
}

/** Whether a creature may stay in a place. */
export function isFree(state: OnMap, id: string, at: Place): boolean {
  const size = sizeOf(formOf(findCombatant(state, id)));
  return (
    fitAt(state.space, size, at) !== null &&
    occupantsAt(state, id, at).length === 0
  );
}

/**
 * The closest place to another one where a creature may stay, itself first;
 * `null` if `accept` leaves none.
 */
export function closestPlace(
  state: OnMap,
  id: string,
  { x, y, elevation = 0 }: Place,
  accept: (place: Place) => boolean = () => true,
): Place | null {
  const { width, height } = state.space.grid;
  const far = (place: Cell) => Math.hypot(place.x - x, place.y - y);
  return (
    Array.from({ length: width * height }, (_, index) => ({
      x: index % width,
      y: Math.floor(index / width),
      elevation,
    }))
      .sort((a, b) => far(a) - far(b))
      .find((place) => accept(place) && isFree(state, id, place)) ?? null
  );
}

/** A creature and those it carries. */
export function groupOf(state: OnMap, id: string): string[] {
  return [id, ...ridersOf(state, id)];
}

/** Whether an area makes a wall of a square. */
export function isWalled(space: Pick<Battlefield, 'areas'>, cell: Cell) {
  return areasAt(space, cell).some(({ terrain }) => terrain.solid);
}

/** Whether an area does something to a creature, once it is there. */
export function concerns(
  { combatants }: Pick<OnMap, 'combatants'>,
  { spared, types }: Pick<LastingArea, 'spared' | 'types'>,
  id: string,
): boolean {
  const { type = 'humanoid' } = findCombatant({ combatants }, id).creature;
  return !spared.includes(id) && (types === null || types.includes(type));
}

/** Whether a creature is one of those that an area keeps out. */
export function isBarred(
  { combatants }: Pick<OnMap, 'combatants'>,
  { bars, spared }: Pick<LastingArea, 'bars' | 'spared'>,
  id: string,
): boolean {
  if (!bars || spared.includes(id)) return false;
  const { type = 'humanoid' } = findCombatant({ combatants }, id).creature;
  return (
    (!bars.types || bars.types.includes(type)) && !bars.but?.includes(type)
  );
}

/**
 * What the squares under a creature are, the lasting areas included, but those
 * that do nothing to it.
 */
export function tilesUnder(state: OnMap, id: string, at?: Cell): Terrain[] {
  const { space } = state;
  return areaCells(areaOf(state, id, at))
    .flatMap((cell) => [
      tileAt(space.grid, cell),
      ...areasAt(space, cell)
        .filter(
          (area) =>
            concerns(state, area, id) &&
            !(area.zone.shape === 'emanation' && area.zone.from === id),
        )
        .map(({ terrain }) => terrain),
    ])
    .filter((terrain) => terrain !== undefined);
}

const sets = new WeakMap<readonly string[], ReadonlySet<string>>();

/** The keys of the squares of an area, to look for one of them. */
export function keysIn(squares: readonly string[]): ReadonlySet<string> {
  let keys = sets.get(squares);
  if (!keys) sets.set(squares, (keys = new Set(squares)));
  return keys;
}

/** The lasting areas that cover a square, but those that no longer count there. */
export function areasAt(
  { areas }: Pick<Battlefield, 'areas'>,
  cell: Cell,
): LastingArea[] {
  const key = cellKey(cell);
  const found = Object.values(areas).filter(({ squares }) =>
    keysIn(squares).has(key),
  );
  return found.some(({ quells }) => quells)
    ? found.filter((area) => !isQuellable(area))
    : found;
}

/** Whether an antimagic keeps an area from doing anything where it goes. */
export function isQuellable({
  level,
  quells,
  steady,
}: Pick<LastingArea, 'level' | 'quells' | 'steady'>): boolean {
  return level !== null && !quells && !steady;
}

/** Whether the squares of a creature are in an area: `some`, or all of them. */
function coverage(
  state: OnMap,
  id: string,
  at: Cell | undefined,
  { squares }: Pick<LastingArea, 'squares'>,
): 'all' | 'some' | 'none' {
  const cells = areaCells(areaOf(state, id, at));
  const inside = cells.filter((cell) => keysIn(squares).has(cellKey(cell)));
  if (inside.length === 0) return 'none';
  return inside.length === cells.length ? 'all' : 'some';
}

/** Whether a creature is right on the border of an area. */
export function isAcross(
  state: OnMap,
  id: string,
  area: Pick<LastingArea, 'squares'>,
  at?: Cell,
): boolean {
  return coverage(state, id, at, area) === 'some';
}

/** The closed area whose border a creature would go through, if any. */
export function borderBetween(
  state: OnMap,
  id: string,
  from: Cell,
  to: Cell,
): LastingArea | null {
  const found = Object.values(state.space.areas).find((area) => {
    if (area.closed === null) return false;
    const isIn = coverage(state, id, from, area) === 'all';
    return coverage(state, id, to, area) !== (isIn ? 'all' : 'none');
  });
  return found ?? null;
}

/** Whether a closed box is between two squares: one is in it, not the other. */
export function isSealed(
  { areas }: Pick<Battlefield, 'areas'>,
  a: Cell,
  b: Cell,
): boolean {
  return Object.values(areas).some(
    ({ closed, squares }) =>
      closed === 'box' &&
      keysIn(squares).has(cellKey(a)) !== keysIn(squares).has(cellKey(b)),
  );
}
