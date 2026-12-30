import type { Size } from '@fdw-dnd5/character';
import type { Attack, CombatRefusal, CombatState } from '@fdw-dnd5/combat';
import type { Cell, Grid, Point } from '@fdw-tgk/grid';

/** What is on a square of 5 feet, when it is not plain floor. */
export interface Terrain {
  /** Fills the square, up to the ceiling: a wall. */
  solid?: boolean;
  /** Hides what is behind, and stops nothing else: a curtain. */
  opaque?: boolean;
  difficult?: boolean;
  /** What it gives to who is behind: a low wall, an arrow slit. */
  cover?: 'half' | 'three-quarters';
  /** By fog or foliage. Nothing is seen in or through a `heavily` one. */
  obscured?: 'lightly' | 'heavily';
  /**
   * An opening, and the largest creatures it is made for. Those one size
   * larger squeeze through, as in a difficult terrain.
   */
  opening?: Size;
}

/** A square, and how high above the floor: 0 by default, by 5 feet. */
export interface Place extends Cell {
  elevation?: number;
}

/** Where a creature is: the first square of its space. */
export interface Token extends Required<Place> {
  /** Those of the same side are allies; `null` is the enemy of everyone. */
  side: string | null;
}

export type Illumination = 'dark' | 'dim' | 'bright';

export interface Light {
  /** A place, or the id of the creature that carries it. */
  at: Place | string;
  /** The radius of the bright light, in feet. */
  bright: number;
  /** How much farther the dim light goes, in feet. */
  dim: number;
  /** Lights a cone this way, of these lengths, and not all around. */
  direction?: Point;
}

/** The map of a fight. Plain data. */
export interface Battlefield {
  grid: Grid<Terrain>;
  /** By the id of the creature. */
  tokens: Record<string, Token>;
  /** The light there is without the `lights`. */
  ambient: Illumination;
  lights: Record<string, Light>;
}

/** The state of a fight on a map. */
export interface SpaceState extends CombatState {
  space: Battlefield;
}

/**
 * An area of effect. The sizes are in feet; the points are those of the grid,
 * where the square (2, 3) has its center at (2.5, 3.5). `aim` gives the
 * `origin` and the `direction` of what starts from a creature.
 */
export type Zone =
  | ({ shape: 'sphere'; radius: number } & Origin)
  /** From the floor up, or from the `elevation` of its origin. */
  | ({ shape: 'cylinder'; radius: number; height: number } & Origin)
  /** The origin is the middle of a side. */
  | ({ shape: 'cube'; size: number } & Aim)
  | ({ shape: 'cone'; length: number } & Aim)
  | ({ shape: 'line'; length: number; width: number } & Aim)
  /** Around a creature, which is not in it. */
  | { shape: 'emanation'; from: string; distance: number };

export interface Origin {
  origin: Point;
  elevation?: number;
}

export interface Aim extends Origin {
  /** Of any length. */
  direction: Point;
}

/** A move on the map, as far as it went. */
export interface Moved {
  /** The squares it went through, the last one being where it is. */
  path: Place[];
  /** The opportunity attacks it took. */
  attacks: Attack[];
  /** Why it stopped before the end; `null` if it did not. */
  refusal: CombatRefusal | null;
}
