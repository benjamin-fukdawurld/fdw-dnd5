import { sizeGap, sizeOf } from '@fdw-dnd5/character';
import {
  findCombatant,
  formOf,
  movementCost,
  movementLeft,
  type CombatRefusal,
  type MoveOptions,
} from '@fdw-dnd5/combat';
import { isIncapacitated, modifiersOf } from '@fdw-dnd5/effects';
import {
  cellDistance,
  findPath,
  reachableCells,
  type Cell,
  type PathOptions,
} from '@fdw-tgk/grid';
import {
  SQUARE,
  checkElevation,
  fitAt,
  isAlly,
  occupantsAt,
  tilesUnder,
  tokenOf,
  type OnMap,
} from './battlefield.js';
import type { Place } from './types.js';

export type RouteOptions = Pick<MoveOptions, 'movement' | 'dragging'>;

/** What a step to the next square meets: a refusal, or its terrain. */
export type Step =
  { refusal: CombatRefusal } | { refusal: null; difficult: boolean };

/** Whether a creature may go through the space of another one. */
export function canPass(state: OnMap, id: string, other: string): boolean {
  const mover = findCombatant(state, id);
  const met = findCombatant(state, other);
  const gap = sizeGap(formOf(met), formOf(mover));
  return (
    isAlly(state, id, other) ||
    isIncapacitated(met) ||
    sizeOf(formOf(met)) === 'tiny' ||
    Math.abs(gap) >= 2 ||
    (gap === 1 && modifiersOf(mover.effects, 'nimble').some(Boolean))
  );
}

/**
 * Whether the walls let a creature step from a square to the next one: not
 * across the corner of a wall, nor through it.
 */
export function canStep(
  { combatants, space }: OnMap,
  id: string,
  from: Cell,
  to: Cell,
): boolean {
  const size = sizeOf(formOf(findCombatant({ combatants }, id)));
  const [start, end] = [from, to].map((cell) => fitAt(space, size, cell));
  if (!end) return false;
  if (from.x !== to.x && from.y !== to.y) {
    const sides = [
      { x: from.x, y: to.y },
      { x: to.x, y: from.y },
    ].map((cell) => fitAt(space, size, cell));
    const whole = !start?.parts && !end.parts;
    if (sides.some((fit) => !fit || (whole && fit.parts))) return false;
  }
  // What remains of its space on both sides has to touch.
  if (!start?.parts || !end.parts) return true;
  const after = end.parts;
  return start.parts.some((a) => after.some((b) => cellDistance(a, b) <= 1));
}

/**
 * What a creature meets when it steps to the next square, at the same height
 * or 5 feet above or below. Whether it may stay there is another question.
 */
export function stepTo(
  state: OnMap,
  id: string,
  from: Place,
  to: Place,
  { movement = 'walk' }: RouteOptions = {},
): Step {
  const { x, y, elevation = 0 } = to;
  checkElevation(elevation);
  const climb = Math.abs(elevation - (from.elevation ?? 0)) / SQUARE;
  if (Math.max(cellDistance(from, to), climb) !== 1) {
    throw new Error(`(${x},${y}) is not next to (${from.x},${from.y})`);
  }
  if (!canStep(state, id, from, to)) {
    return { refusal: { code: 'combat.blocked', detail: { x, y } } };
  }
  const size = sizeOf(formOf(findCombatant(state, id)));
  const met = occupantsAt(state, id, to);
  const by = met.find((other) => !canPass(state, id, other));
  if (by !== undefined) {
    return { refusal: { code: 'combat.occupied', detail: { by } } };
  }
  const slows = (other: string) =>
    !isAlly(state, id, other) &&
    sizeOf(formOf(findCombatant(state, other))) !== 'tiny';
  return {
    refusal: null,
    difficult:
      met.some(slows) ||
      fitAt(state.space, size, to)?.narrow === true ||
      (movement !== 'fly' &&
        tilesUnder(state, id, to).some(({ difficult }) => difficult)),
  };
}

/** The costs of the steps, for the paths of the grid. */
function pathOptions(
  state: OnMap,
  id: string,
  options: RouteOptions,
): PathOptions {
  const { elevation } = tokenOf(state, id);
  const cost = (difficult: boolean) =>
    movementCost(state, id, SQUARE, { ...options, difficult }).needed;
  const [plain, difficult] = [cost(false), cost(true)];
  return {
    grid: state.space.grid,
    cost: (from, to) => {
      const step = stepTo(
        state,
        id,
        { ...from, elevation },
        { ...to, elevation },
        options,
      );
      if (step.refusal) return null;
      return step.difficult ? difficult : plain;
    },
  };
}

/**
 * The cheapest way to a square, at the same height, and the feet of movement
 * it takes; `null` if there is none. It may take more than what is left.
 */
export function findRoute(
  state: OnMap,
  id: string,
  { x, y }: Cell,
  options: RouteOptions = {},
): { path: Place[]; feet: number } | null {
  const from = tokenOf(state, id);
  const { elevation } = from;
  const to = { x, y, elevation };
  if (occupantsAt(state, id, to).length > 0) return null;
  const found = findPath(from, to, pathOptions(state, id, options));
  return (
    found && {
      path: found.cells.map((cell) => ({ ...cell, elevation })),
      feet: found.cost,
    }
  );
}

/** The squares where a creature may end its move now, with their cost. */
export function squaresInReach(
  state: OnMap,
  id: string,
  options: RouteOptions = {},
): { cell: Cell; feet: number }[] {
  const from = tokenOf(state, id);
  const { elevation } = from;
  const { speed } = movementCost(state, id, 0, options);
  const max = movementLeft(findCombatant(state, id), speed);
  return reachableCells(from, { ...pathOptions(state, id, options), max })
    .filter(
      ({ cell }) => occupantsAt(state, id, { ...cell, elevation }).length === 0,
    )
    .map(({ cell, cost }) => ({ cell, feet: cost }));
}
