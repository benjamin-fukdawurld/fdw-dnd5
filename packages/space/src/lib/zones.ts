import {
  coverBonus,
  findCombatant,
  isAway,
  type Cover,
} from '@fdw-dnd5/combat';
import type { Situation } from '@fdw-dnd5/character';
import {
  areaCells,
  areaDistance,
  cellsAround,
  isLineClear,
  vantagesOf,
  type Cell,
  type Point,
  type Vantage,
} from '@fdw-tgk/grid';
import {
  SQUARE,
  areaOf,
  heightsOf,
  isSealed,
  othersOn,
  type OnMap,
} from './battlefield.js';
import { cellOf, coverFrom, wallsOf } from './sight.js';
import type { Aim, Zone } from './types.js';

/** Where the calculations on the points are not exact. */
const EPSILON = 1e-9;

/** The middle of the space of a creature. */
export function centerOf(state: OnMap, id: string): Point {
  const { x, y, size } = areaOf(state, id);
  return { x: x + size / 2, y: y + size / 2 };
}

/**
 * From the edge of the space of a creature towards another one, or a point:
 * where a cone, a cube or a line starts.
 */
export function aim(
  state: OnMap,
  id: string,
  toward: string | Point,
): Aim & { elevation: number } {
  const { size } = areaOf(state, id);
  const center = centerOf(state, id);
  const goal = typeof toward === 'string' ? centerOf(state, toward) : toward;
  const direction = { x: goal.x - center.x, y: goal.y - center.y };
  const longest = Math.max(Math.abs(direction.x), Math.abs(direction.y));
  if (longest === 0) throw new Error(`"${id}" aims at itself`);
  const edge = (value: number) => (value / longest) * (size / 2);
  return {
    origin: {
      x: center.x + edge(direction.x),
      y: center.y + edge(direction.y),
    },
    direction,
    elevation: heightsOf(state, id).low,
  };
}

/** Whether what is in a square, between two heights, is in the shape. */
function isWithin(
  state: OnMap,
  zone: Zone,
  cell: Cell,
  { low, high }: { low: number; high: number },
): boolean {
  if (zone.shape === 'emanation') {
    const { from, distance } = zone;
    const body = heightsOf(state, from);
    return (
      Math.max(
        areaDistance(areaOf(state, from), { ...cell, size: 1 }) * SQUARE,
        low - body.high + SQUARE,
        body.low - high + SQUARE,
      ) <= distance
    );
  }

  const { origin, elevation = 0 } = zone;
  const x = (cell.x + 0.5 - origin.x) * SQUARE;
  const y = (cell.y + 0.5 - origin.y) * SQUARE;
  /** How far above or below the origin. */
  const off = Math.max(0, low - elevation, elevation - high);
  // One edge only: a width of two squares is never three.
  const isAcross = (value: number, width: number) =>
    value >= -width / 2 - EPSILON && value < width / 2 - EPSILON;
  const inLayer = (height: number) =>
    low < elevation + height && Math.max(high, low + EPSILON) > elevation;
  if (zone.shape === 'sphere') {
    return Math.hypot(x, y, off) <= zone.radius + EPSILON;
  }
  if (zone.shape === 'cylinder') {
    return Math.hypot(x, y) <= zone.radius + EPSILON && inLayer(zone.height);
  }
  if (zone.shape === 'ring') {
    const away = Math.hypot(x, y);
    return (
      away <= zone.radius + EPSILON &&
      away > zone.radius - zone.width + EPSILON &&
      inLayer(zone.height)
    );
  }
  if (zone.shape === 'square') {
    return isAcross(x, zone.size) && isAcross(y, zone.size) && off === 0;
  }

  const { direction } = zone;
  const norm = Math.hypot(direction.x, direction.y);
  if (norm === 0) throw new Error(`A ${zone.shape} needs a direction`);
  const along = (x * direction.x + y * direction.y) / norm;
  const aside = (y * direction.x - x * direction.y) / norm;
  const upTo = (length: number) => along > 0 && along <= length + EPSILON;
  const across = (width: number) => isAcross(aside, width);
  switch (zone.shape) {
    case 'cube':
      return upTo(zone.size) && across(zone.size) && inLayer(zone.size);
    case 'cone':
      return upTo(zone.length) && Math.hypot(aside, off) <= along / 2 + EPSILON;
    case 'line':
      return (
        upTo(zone.length) &&
        across(zone.width) &&
        (zone.height === undefined
          ? off <= zone.width / 2
          : inLayer(zone.height))
      );
  }
}

/** Whether a straight line goes from the origin of a zone to a square. */
function reaches(state: OnMap, zone: Zone): (cell: Cell) => boolean {
  const walls = wallsOf(state.space);
  const starts: Vantage[] =
    zone.shape === 'emanation'
      ? vantagesOf(areaOf(state, zone.from))
      : [{ point: zone.origin, cells: cellsAround(zone.origin) }];
  const source =
    zone.shape === 'emanation' ? areaOf(state, zone.from) : cellOf(zone.origin);
  return (cell) => {
    if (isSealed(state.space, source, cell)) return false;
    const middle = {
      point: { x: cell.x + 0.5, y: cell.y + 0.5 },
      cells: [cell],
    };
    const ends = [middle, ...vantagesOf({ ...cell, size: 1 })];
    return starts.some((start) =>
      ends.some((end) => isLineClear(start, end, walls)),
    );
  };
}

/**
 * The squares of an area of effect, those whose center is in the shape, but
 * not what is behind a total cover.
 */
export function squaresIn(state: OnMap, zone: Zone): Cell[] {
  const { width, height } = state.space.grid;
  const level =
    zone.shape === 'emanation'
      ? heightsOf(state, zone.from).low
      : (zone.elevation ?? 0);
  const isReached = reaches(state, zone);
  return Array.from({ length: width * height }, (_, index) => ({
    x: index % width,
    y: Math.floor(index / width),
  })).filter(
    (cell) =>
      isWithin(state, zone, cell, { low: level, high: level }) &&
      isReached(cell),
  );
}

/** Whether a creature is in an area of effect, even by one square. */
export function isInZone(state: OnMap, zone: Zone, id: string): boolean {
  if (zone.shape === 'emanation' && zone.from === id) return false;
  const isReached = reaches(state, zone);
  const heights = heightsOf(state, id);
  return areaCells(areaOf(state, id)).some(
    (cell) => isWithin(state, zone, cell, heights) && isReached(cell),
  );
}

/**
 * The living creatures in an area of effect, even by one square, and their
 * cover from its origin. Those on another plane are not there.
 */
export function creaturesIn(
  state: OnMap,
  zone: Zone,
): { id: string; cover: Exclude<Cover, 'total'> | null }[] {
  const from = zone.shape === 'emanation' ? zone.from : zone.origin;
  return othersOn(state)
    .filter(
      (id) => !isAway(findCombatant(state, id)) && isInZone(state, zone, id),
    )
    .map((id) => {
      const cover = coverFrom(state, from, id);
      return { id, cover: cover === 'total' ? 'three-quarters' : cover };
    });
}

/** From a creature to a point of the map, in feet, counted in squares. */
export function distanceToPoint(
  state: OnMap,
  id: string,
  { x, y }: Point,
  elevation = 0,
): number {
  const area = areaOf(state, id);
  const { low, high } = heightsOf(state, id);
  const squares = cellsAround({ x, y }).map((cell) =>
    areaDistance(area, { ...cell, size: 1 }),
  );
  return Math.max(
    0,
    SQUARE * Math.min(...squares),
    elevation - high + SQUARE,
    low - elevation,
  );
}

/**
 * Where an area that a creature puts at a point really starts: there, or on the
 * near side of the wall that is in the way.
 */
export function originFor(state: OnMap, id: string, point: Point): Point {
  const walls = wallsOf(state.space);
  const vantage = (to: Point): Vantage => ({
    point: to,
    cells: cellsAround(to),
  });
  const isClear = (start: Vantage, to: Point) =>
    isLineClear(start, vantage(to), walls);
  const starts = vantagesOf(areaOf(state, id));
  if (starts.some((start) => isClear(start, point))) return point;

  const center = centerOf(state, id);
  const [dx, dy] = [point.x - center.x, point.y - center.y];
  const steps = Math.ceil(2 * Math.max(Math.abs(dx), Math.abs(dy)));
  /** The closest corner, side or center of a square. */
  const snap = (value: number) => Math.round(2 * value) / 2;
  let last = center;
  for (let step = 1; step < steps; step += 1) {
    const next = {
      x: snap(center.x + (dx * step) / steps),
      y: snap(center.y + (dy * step) / steps),
    };
    if (!isClear(vantage(center), next)) break;
    last = next;
  }
  return last;
}

/** What a cover brings to a dexterity saving throw. */
export function coverSituation(
  cover: Exclude<Cover, 'total'> | null,
): Situation {
  return cover ? { bonuses: [coverBonus(cover)] } : {};
}
