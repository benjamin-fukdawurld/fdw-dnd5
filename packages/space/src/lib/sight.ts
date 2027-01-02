import { sizeGap, type Situation } from '@fdw-dnd5/character';
import {
  canSee,
  findCombatant,
  formOf,
  statusOf,
  type Cover,
  type Side,
} from '@fdw-dnd5/combat';
import { isIncapacitated, modifiersOf } from '@fdw-dnd5/effects';
import {
  areaCells,
  cellKey,
  cellsAround,
  hasLineOfSight,
  isInside,
  isLineClear,
  tileAt,
  vantagesOf,
  type Area,
  type Blocks,
  type Cell,
  type Point,
  type Vantage,
} from '@fdw-tgk/grid';
import {
  SQUARE,
  areaOf,
  areasAt,
  distanceBetween,
  heightsOf,
  isAlly,
  isSealed,
  isTogether,
  isWalled,
  keysIn,
  othersOn,
  tokenOf,
  type OnMap,
} from './battlefield.js';
import type {
  Battlefield,
  Illumination,
  Light,
  Place,
  Terrain,
} from './types.js';

const LEVELS: readonly Illumination[] = ['dark', 'dim', 'bright'];
const COVERS = [null, 'half', 'three-quarters', 'total'] as const;

/** What stops everything: the walls, and the border of the map. */
export function wallsOf(space: Pick<Battlefield, 'grid' | 'areas'>): Blocks {
  const { grid } = space;
  return (cell) =>
    !isInside(grid, cell) ||
    tileAt(grid, cell)?.solid === true ||
    isWalled(space, cell);
}

/** The square where a point is. */
export const cellOf = ({ x, y }: Point): Cell => ({
  x: Math.floor(x),
  y: Math.floor(y),
});

/** What stops the sight, the fog included, and the darkness made by magic. */
function screensOf(
  space: Pick<Battlefield, 'grid' | 'areas'>,
  { throughDarkness = false }: { throughDarkness?: boolean } = {},
): Blocks {
  const { grid } = space;
  const hides = (terrain: Terrain | undefined) =>
    (terrain?.solid === true && !terrain.clear) ||
    terrain?.opaque === true ||
    terrain?.obscured === 'heavily';
  return (cell) =>
    !isInside(grid, cell) ||
    hides(tileAt(space.grid, cell)) ||
    areasAt(space, cell).some(
      ({ terrain, dark }) => hides(terrain) || (dark && !throughDarkness),
    );
}

/**
 * The cover of a creature against what comes from another one, or from a
 * point. Lines go from a corner of the attacker to the four corners of a
 * square of the target, the best ones for the attacker. A wall that stops one
 * or two of them gives half cover, three of them three-quarters, all of them
 * total. A low wall or a creature in the way gives its own.
 */
export function coverFrom(
  state: OnMap,
  origin: string | Point,
  target: string,
): Cover | null {
  const { space } = state;
  const area = areaOf(state, target);
  const own = typeof origin === 'string' ? origin : null;
  const from = own === null ? cellOf(origin as Point) : areaOf(state, own);
  if (isSealed(space, from, area)) return 'total';
  const starts: Vantage[] =
    typeof origin === 'string'
      ? vantagesOf(areaOf(state, origin))
      : [{ point: origin, cells: cellsAround(origin) }];
  const walls = wallsOf(space);
  const isLow = [own ?? target, target].every(
    (id) => tokenOf(state, id).elevation === 0,
  );
  const ends = new Set(
    [area, ...(own === null ? [] : [areaOf(state, own)])]
      .flatMap(areaCells)
      .map(cellKey),
  );
  const creatures = bodiesBetween(state, own, target);
  const tileGives = (cell: Cell, cover: Cover) =>
    isLow &&
    !ends.has(cellKey(cell)) &&
    [
      tileAt(space.grid, cell),
      ...areasAt(space, cell).map(({ terrain }) => terrain),
    ].some((terrain) => terrain?.cover === cover);
  const obstacles: Record<'half' | 'three-quarters', Blocks> = {
    half: (cell) =>
      tileGives(cell, 'half') ||
      (creatures.has(cellKey(cell)) && !ends.has(cellKey(cell))),
    'three-quarters': (cell) => tileGives(cell, 'three-quarters'),
  };

  let best = COVERS.length - 1;
  for (const square of areaCells(area)) {
    if (walls(square)) continue;
    const corners = vantagesOf({ ...square, size: 1 });
    for (const start of starts) {
      const stopped = (blocks: Blocks) =>
        corners.filter((end) => !isLineClear(start, end, blocks)).length;
      const byWalls = stopped(walls);
      let rank = [0, 1, 1, 2, 3][byWalls];
      if (rank < 2 && stopped(obstacles['three-quarters']) > 0) rank = 2;
      if (rank < 1 && stopped(obstacles.half) > 0) rank = 1;
      best = Math.min(best, rank);
      if (best === 0) return null;
    }
  }
  return COVERS[best];
}

/** The squares of the creatures that may stand between two others. */
function bodiesBetween(
  state: OnMap,
  origin: string | null,
  target: string,
  accept: (id: string) => boolean = () => true,
): Set<string> {
  const ends = [target, ...(origin === null ? [] : [origin])];
  const heights = ends.map((id) => heightsOf(state, id));
  const low = Math.min(...heights.map((height) => height.low));
  const high = Math.max(...heights.map((height) => height.high));
  const between = othersOn(state).filter((id) => {
    const body = heightsOf(state, id);
    return (
      !ends.some((end) => isTogether(state, id, end)) &&
      body.low < high &&
      body.high > low &&
      accept(id)
    );
  });
  return new Set(
    between.flatMap((id) => areaCells(areaOf(state, id)).map(cellKey)),
  );
}

/**
 * The light of a square: the ambient one, or that of a better source. Nothing
 * lights a darkness made by magic.
 */
export function lightAt(state: OnMap, cell: Cell): Illumination {
  const { space } = state;
  const covering = areasAt(space, cell);
  if (covering.some(({ dark }) => dark)) return 'dark';
  const key = cellKey(cell);
  const glows = Object.values(space.areas).some(({ glowing }) =>
    keysIn(glowing).has(key),
  );
  const screens = screensOf(space);
  let best = Math.max(
    LEVELS.indexOf(space.ambient),
    glows ? 1 : 0,
    ...covering.map(({ light }) => (light ? LEVELS.indexOf(light) : 0)),
  );
  for (const light of lightsOf(state)) {
    const { at, bright, dim, direction } = light;
    const carried = typeof at === 'string';
    const area: Area = carried ? areaOf(state, at) : { ...at, size: 1 };
    const place: Place = carried ? tokenOf(state, at) : at;
    const half = area.size / 2;
    const x = SQUARE * (cell.x + 0.5 - area.x - half);
    const y = SQUARE * (cell.y + 0.5 - area.y - half);
    const height = place.elevation ?? 0;
    const away = direction
      ? distanceInCone({ x, y }, height, direction)
      : Math.hypot(x, y, height);
    const level = away <= bright ? 2 : away <= bright + dim ? 1 : 0;
    if (level > best && hasLineOfSight(area, { ...cell, size: 1 }, screens)) {
      best = level;
    }
  }
  return LEVELS[best];
}

/** The lights of the map, with those of the spells that go on. */
function lightsOf({ combatants, space }: OnMap): Light[] {
  return [
    ...Object.values(space.lights),
    ...Object.values(space.areas).flatMap(({ zone, sheds }) => {
      if (!sheds || zone.shape === 'emanation') return [];
      const { origin, elevation = 0 } = zone;
      const [x, y] = [Math.floor(origin.x), Math.floor(origin.y)];
      return [{ ...sheds, at: { x, y, elevation } }];
    }),
    ...Object.keys(space.tokens).flatMap((at) =>
      Object.hasOwn(combatants, at)
        ? modifiersOf(combatants[at].effects, 'sheds').map((sheds) => ({
            ...sheds,
            at,
          }))
        : [],
    ),
  ];
}

/** How far along a cone a point is, from its tip; never reached beside it. */
function distanceInCone(to: Point, height: number, direction: Point): number {
  const norm = Math.hypot(direction.x, direction.y);
  if (norm === 0) throw new Error('A light needs a direction');
  const along = (to.x * direction.x + to.y * direction.y) / norm;
  const aside = (to.y * direction.x - to.x * direction.y) / norm;
  // The square it comes from is lit too.
  if (to.x === 0 && to.y === 0) return 0;
  return along > 0 && Math.hypot(aside, height) <= along / 2 ? along : Infinity;
}

/** Whether a creature is in dim light or darkness, all of its space. */
export function isShaded(state: OnMap, id: string): boolean {
  return areaCells(areaOf(state, id)).every(
    (cell) => lightAt(state, cell) !== 'bright',
  );
}

/**
 * How well the light, the fog and the obstacles let a creature see another
 * one, with its senses: `clear`, `dim` when lightly obscured, or `null`. The
 * conditions, as `blinded`, are not counted: see `sees`.
 */
export function viewOf(
  state: OnMap,
  seer: string,
  target: string,
): 'clear' | 'dim' | null {
  const distance = distanceBetween(state, seer, target);
  return viewOfArea(state, seer, areaOf(state, target), distance);
}

/** The same, of a part of the map at some distance. */
export function viewOfArea(
  state: OnMap,
  seer: string,
  to: Area,
  distance: number,
): 'clear' | 'dim' | null {
  const { space } = state;
  const from = areaOf(state, seer);
  const {
    blindsight = 0,
    darkvision = 0,
    truesight = 0,
  } = formOf(findCombatant(state, seer)).senses ?? {};
  if (blindsight >= distance && hasLineOfSight(from, to, wallsOf(space))) {
    return 'clear';
  }

  const isTrue = truesight >= distance;
  const screens = screensOf(space, { throughDarkness: isTrue });
  let best: 'dim' | null = null;
  for (const cell of areaCells(to)) {
    if (!hasLineOfSight(from, { ...cell, size: 1 }, screens)) continue;
    let level = LEVELS.indexOf(lightAt(state, cell));
    if (isTrue) level = 2;
    else if (darkvision >= distance) level = Math.min(2, level + 1);
    if (level === 0) continue;
    const isObscured =
      tileAt(space.grid, cell)?.obscured !== undefined ||
      areasAt(space, cell).some(({ terrain }) => terrain.obscured);
    if (level === 2 && !isObscured) return 'clear';
    best = 'dim';
  }
  return best;
}

/** Whether a creature sees another one, everything counted. */
export function sees(state: OnMap, seer: string, target: string): boolean {
  const { combatants } = state;
  return (
    viewOf(state, seer, target) !== null &&
    canSee(
      statusOf(findCombatant({ combatants }, seer)),
      findCombatant({ combatants }, target),
      distanceBetween(state, seer, target),
    )
  );
}

/**
 * Whether a creature knows where another one is: it sees it, or feels it move
 * on the ground with `tremorsense`, even behind a wall.
 */
export function perceives(state: OnMap, seer: string, target: string): boolean {
  const { tremorsense = 0 } = formOf(findCombatant(state, seer)).senses ?? {};
  return (
    sees(state, seer, target) ||
    (tremorsense >= distanceBetween(state, seer, target) &&
      [seer, target].every((id) => tokenOf(state, id).elevation === 0))
  );
}

/** What the map says of an attack: how far, behind what, and who sees whom. */
export function lineOfAttack(
  state: OnMap,
  attacker: string,
  target: string,
): { distance: number; cover?: Cover; unseen: Side[] } {
  const cover = coverFrom(state, attacker, target);
  const unseen: Side[] = [];
  if (!viewOf(state, target, attacker)) unseen.push('attacker');
  if (!viewOf(state, attacker, target)) unseen.push('target');
  return {
    distance: distanceBetween(state, attacker, target),
    ...(cover && { cover }),
    unseen,
  };
}

/**
 * The enemies next to a creature, but its target, that see it and can act: they
 * hinder its shots, and the attack rolls of its spells from afar.
 */
export function harassersOf(
  state: OnMap,
  id: string,
  target?: string,
): string[] {
  return othersOn(state, id).filter(
    (other) =>
      other !== target &&
      !isAlly(state, id, other) &&
      !isTogether(state, id, other) &&
      distanceBetween(state, id, other) <= SQUARE &&
      !isIncapacitated(findCombatant(state, other)) &&
      sees(state, other, id),
  );
}

/** What the map does to a check made to see a creature. */
export function sightSituation(
  state: OnMap,
  seer: string,
  target: string,
): Situation {
  const view = viewOf(state, seer, target);
  if (view === null) return { automatic: 'failure' };
  return view === 'dim' ? { disadvantage: ['lightly obscured'] } : {};
}

/**
 * Who keeps a creature from hiding: the enemies that see it. Out of the sight
 * of all of them, it is behind something, or heavily obscured. For some, being
 * behind a larger creature is enough.
 */
export function watchersOf(state: OnMap, id: string): string[] {
  return othersOn(state, id).filter(
    (other) =>
      !isAlly(state, id, other) &&
      !isTogether(state, id, other) &&
      sees(state, other, id) &&
      !isBehindLarger(state, id, other),
  );
}

/** Whether larger creatures hide one that knows how to use them. */
function isBehindLarger(state: OnMap, id: string, seer: string): boolean {
  const hider = findCombatant(state, id);
  if (!modifiersOf(hider.effects, 'hidesBehind').some(Boolean)) return false;
  const bodies = bodiesBetween(
    state,
    seer,
    id,
    (other) => sizeGap(formOf(findCombatant(state, other)), formOf(hider)) >= 1,
  );
  // In the way from the middle of one to the middle of the other.
  const [start, end] = [seer, id].map((who): Vantage => {
    const { x, y, size } = areaOf(state, who);
    const point = { x: x + size / 2, y: y + size / 2 };
    return { point, cells: cellsAround(point) };
  });
  return !isLineClear(start, end, (cell) => bodies.has(cellKey(cell)));
}
