import type { CreatureType, Size } from '@fdw-dnd5/character';
import type { Attack, CombatRefusal, CombatState } from '@fdw-dnd5/combat';
import type {
  ActiveEffect,
  EffectInput,
  RepeatedSave,
  Until,
} from '@fdw-dnd5/effects';
import type { Cell, Grid, Point } from '@fdw-tgk/grid';

/** What is on a square of 5 feet, when it is not plain floor. */
export interface Terrain {
  /** Fills the square, up to the ceiling: a wall. */
  solid?: boolean;
  /** Seen through, though `solid`: glass, or a wall of force. */
  clear?: boolean;
  /** Hides what is behind, and stops nothing else: a curtain. */
  opaque?: boolean;
  /** Or how many feet more each foot takes, as through thorns. */
  difficult?: boolean | number;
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
  /** Those that last: see `Areas`, which adds them. */
  areas: Record<string, LastingArea>;
  /** How high above the floor, in feet; none in the open. */
  ceiling?: number;
}

/** An area that stays on the map: a fog, a wall of fire, caltrops… */
export interface LastingArea {
  /** What it is: the name of its `AreaDefinition`, if it has one. */
  id: string;
  zone: Zone;
  /** Who made it. */
  source: string | null;
  /** `null` when it lasts until it is removed. */
  until: Until | null;
  /** The id of who concentrates on it: it ends with that concentration. */
  heldBy?: string;
  /** That of its spell; `null` if it is not magical. */
  level: number | null;
  /** What it makes of its squares, up to the ceiling. */
  terrain: Omit<Terrain, 'opening'>;
  /** A magical darkness: neither darkvision nor a light goes through. */
  dark: boolean;
  /** The light that fills it. */
  light: 'dim' | 'bright' | null;
  /** How much farther than a sphere it sheds a dim light, in feet. */
  glow: number;
  /** The light it gives around its origin, in feet, as one of the `lights`. */
  sheds: Pick<Light, 'bright' | 'dim'> | null;
  /** The creature that it moves with, and how far its origin is from it. */
  follows: ({ id: string } & Point) | null;
  /** Its `effect`, or what its definition puts under its `id`, ends outside. */
  binds: boolean;
  /**
   * The highest level of the spells it ends where it overlaps them: those of
   * light for a darkness, those of darkness for a light.
   */
  dispels: number | null;
  /** What a creature has as long as it is inside, under the `id`. */
  effect: Pick<EffectInput, 'conditions' | 'data' | 'modifiers'> | null;
  /**
   * Where the end of a turn counts too: a side of a wall of fire, or what is
   * around a ball of fire.
   */
  beside: Zone | null;
  /** Whether that is at the start of a turn, and not at its end. */
  besideOn: 'start' | 'end';
  /** Those it does nothing to. */
  spared: string[];
  /** The only types of creature it does something to; `null` for all. */
  types: CreatureType[] | null;
  /**
   * The creatures that do not walk into it: of these `types`, or all `but`
   * these. It ends when it moves over one of them.
   */
  bars: { types?: CreatureType[]; but?: CreatureType[] } | null;
  /** The highest level of the spells from outside that do nothing inside. */
  shields: number | null;
  /** Nobody teleports `in`, or neither in nor out, `both`. */
  anchors: 'in' | 'both' | null;
  /**
   * Who stops at its border, both ways: whoever walks, `cage`, or anything at
   * all but the sight, `box`.
   */
  closed: 'cage' | 'box' | null;
  /** The saving throw that lets who is in it teleport out of it. */
  escape: Pick<RepeatedSave, 'ability' | 'difficulty'> | null;
  /** No other magic does anything inside, even to who it starts from. */
  quells: boolean;
  /** What `quells` does nothing to it. */
  steady: boolean;
  /** The key of the area that it ends with. */
  partOf: string | null;
  /** How far from its `source` it moves at the start of each of its turns. */
  drifts: number;
  /** When it drifts, those inside go with it. */
  carries: boolean;
  /**
   * How much of its height it loses at the end of each turn of its `source`,
   * once it has drifted; without any left, it ends.
   */
  sinks: number;
  /** How many turns its `source` has started since it is there. */
  turns: number;
  /** For its definition to read. */
  data: ActiveEffect['data'];

  /** The keys of its squares, on the level of its origin. */
  squares: string[];
  /** Those that its `glow` lights. */
  glowing: string[];
  /** The creatures in it. */
  inside: string[];
  /** Those that came in, until it acts on them. */
  entered: string[];
  /** Those it has acted on in the turn being played, when that is limited. */
  met: string[];
  /** It has ended, but for what it does then: see `AreaMoment`. */
  over: boolean;
}

/** What a lasting area starts from; the rest has a default. */
export type AreaInput = Pick<LastingArea, 'id' | 'zone'> &
  Partial<
    Omit<
      LastingArea,
      | ('id' | 'zone' | 'squares' | 'glowing' | 'inside' | 'entered')
      | ('turns' | 'over')
    >
  >;

/**
 * When an area acts: on who comes in, or into whose space it moves; on each
 * `step` of who moves inside; at the start or the end of the turn of who is in
 * it.
 */
export type AreaMoment = 'enter' | 'step' | 'start' | 'end';

/**
 * When an area acts on all those inside at once: at the start or the end of
 * the turns of its `source`; when it has `ended`, whatever ends it.
 */
export type SweepMoment = 'source-start' | 'source-end' | 'ended';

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
  /** Up to a `height` from its origin, for a wall. */
  | ({ shape: 'line'; length: number; width: number; height?: number } & Aim)
  /** The wall of a round tower, `width` thick inside of its `radius`. */
  | ({
      shape: 'ring';
      radius: number;
      width: number;
      height: number;
    } & Origin)
  /** On the ground, around its origin: nothing above it is in. */
  | ({ shape: 'square'; size: number } & Origin)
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
