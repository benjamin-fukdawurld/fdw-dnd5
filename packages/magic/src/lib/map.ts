import {
  concentrationOf,
  findCombatant,
  valueOf,
  type Combat,
  type Context,
  type Result,
  type SpellTarget,
} from '@fdw-dnd5/combat';
import {
  SQUARE,
  aim,
  areaIn,
  centerOf,
  creaturesIn,
  distanceToPoint,
  harassersOf,
  lineOfAttack,
  originFor,
  squaresIn,
  tokenOf,
  type Origin,
  type Space,
  type SpaceState,
  type Zone,
} from '@fdw-dnd5/space';
import { readiedOf } from './casting.js';
import { Magic, untilOf } from './magic.js';
import type {
  CastRequest,
  Casting,
  CastingPlan,
  Lasting,
  ReadyRequest,
  ReleaseRequest,
  Spell,
  Spells,
} from './types.js';

type Point = Origin['origin'];

/** A point of the grid, and how high above the floor. */
export type Spot = Point & { elevation?: number };

/** How a spell is cast on a map, which knows the distances and the cover. */
export interface MapCastRequest extends Omit<
  CastRequest,
  'targets' | 'distance'
> {
  /** Not for an area. */
  targets?: readonly (string | Pick<SpellTarget, 'id' | 'situation'>)[];
  /**
   * Where an area starts, or what a cone, a cube or a line from the caster
   * points to: a point, or the middle of a creature.
   */
  at?: string | Spot;
  /** Where a wall or a cube goes from there; away from the caster by default. */
  toward?: string | Point;
  /** Of a wall, in feet: as long as it may be by default. */
  length?: number;
  /** The side that a wall burns, seen from its origin; the right by default. */
  side?: 'left' | 'right';
  /** Those that the caster keeps out of it, for the spells that allow it. */
  spared?: readonly string[];
}

/** What a readied spell is released at, on a map. */
export type MapReleaseRequest = Omit<
  MapCastRequest,
  'source' | 'slot' | 'ritual' | 'free' | 'materials'
>;

/** A casting on a map. */
export interface MapCasting extends Casting {
  /** Its area of effect. */
  zone: Zone | null;
  /** The key of what stays on the map, in `space.areas`. */
  area: string | null;
}

/**
 * The spells of a fight on a map. It puts `Magic` on the map of a `Space`: it
 * finds who is in an area, measures the distances, and leaves on the map the
 * areas that last.
 */
export class MapMagic<C extends SpaceState = SpaceState> {
  readonly magic: Magic<C>;
  readonly combat: Combat<C>;

  constructor(
    readonly space: Space<C>,
    readonly spells: Spells,
  ) {
    this.combat = space.combat;
    this.magic = new Magic(this.combat, spells);
    // Out of a fight, the state has no map.
    const isOnMap = (state: Readonly<C>) => 'space' in state;
    this.magic.map = {
      line: (state, from, to) =>
        isOnMap(state) ? lineOfAttack(state, from, to) : null,
      around: (state, id) =>
        isOnMap(state)
          ? Object.entries(state.space.areas).flatMap(([key, { zone }]) =>
              zone.shape === 'emanation' && zone.from === id ? [key] : [],
            )
          : [],
      spellOf: (state, key) => {
        if (!isOnMap(state) || !Object.hasOwn(state.space.areas, key)) {
          return null;
        }
        const { id, source, level } = areaIn(state, key);
        return level === null ? null : { spell: id, source, level };
      },
      end: (ctx, key) => space.areas.end(ctx, key),
    };
    for (const [id, { lasting }] of Object.entries(spells)) {
      if (lasting) this.register(id, lasting);
    }
  }

  /** Casts a spell: see `Magic.cast`, the map gives the rest. */
  cast(
    ctx: Context<C>,
    id: string,
    spell: string,
    request: MapCastRequest = {},
  ): Promise<Result<MapCasting>> {
    const { source, slot, ritual, free, materials } = request;
    const way = { source, slot, ritual, free, materials };
    return this.combat.action(
      ctx,
      `Cast on the map: ${spell}`,
      async (child) => {
        const { left, ...plan } = this.magic.plan(child, id, spell, way);
        // Only the last action of a long casting needs a place.
        if (left > 0) {
          const run = await this.magic.cast(child, id, spell, way);
          return { ...valueOf(child, run), zone: null, area: null };
        }
        return (await this.place(child, plan, request, (aimed) =>
          this.magic.cast(child, id, spell, { ...way, ...aimed }),
        )) as MapCasting;
      },
    );
  }

  /** Readies a spell: see `Magic.ready`. */
  ready(
    ctx: Context<C>,
    id: string,
    spell: string,
    request: ReadyRequest,
  ): Promise<Result<Casting>> {
    return this.magic.ready(ctx, id, spell, request);
  }

  /** Releases a readied spell: see `Magic.release`, the map gives the rest. */
  release(
    ctx: Context<C>,
    id: string,
    request: MapReleaseRequest = {},
  ): Promise<Result<MapCasting | null>> {
    return this.combat.action(ctx, 'Release on the map', async (child) => {
      const plan = readiedOf(findCombatant(child.value, id));
      if (!plan) return null;
      return this.place(child, plan, request, (aimed) =>
        this.magic.release(child, id, aimed),
      );
    });
  }

  /** Finds what a spell reaches, has it cast, and leaves what lasts. */
  private async place(
    ctx: Context<C>,
    plan: CastingPlan,
    request: MapReleaseRequest,
    cast: (aimed: ReleaseRequest) => Promise<Result<Casting | null>>,
  ): Promise<MapCasting | null> {
    const { caster: id, spell } = plan;
    const { targets, at, aimedAt, spared = [] } = request;
    const data = this.spells[spell];
    const { area, lasting } = data;
    if (spared.length > 0 && !lasting?.spares) {
      throw new Error(`"${spell}" spares nobody`);
    }
    if (!area) {
      const aimed =
        aimedAt === undefined
          ? {
              targets: targets?.map((target) =>
                this.lineTo(ctx.value, id, data, target),
              ),
            }
          : { aimedAt, distance: distanceToArea(ctx.value, id, aimedAt) };
      const casting = valueOf(ctx, await cast(aimed));
      return casting && { ...casting, zone: null, area: null };
    }

    const zone = zoneOf(ctx.value, plan, data, request);
    const found = appears(lasting)
      ? creaturesIn(ctx.value, zone).filter((one) => !spared.includes(one.id))
      : [];
    const casting = valueOf(
      ctx,
      await cast({
        targets: found.map(({ id: target, cover }) => ({
          id: target,
          ...(cover && { cover }),
        })),
        distance: data.range === 'self' ? 0 : distanceTo(ctx.value, id, at),
      }),
    );
    if (!casting) return null;
    const key =
      lasting &&
      casting.counteredBy === undefined &&
      !this.isLost(ctx.value, id, spell)
        ? this.leave(ctx, plan, zone, request, casting)
        : null;
    return { ...casting, zone, area: key };
  }

  /**
   * Moves the area of a spell, for the action that it takes. It comes into the
   * spaces it goes through.
   */
  move(
    ctx: Context<C>,
    id: string,
    spell: string,
    to: Spot,
  ): Promise<Result<void>> {
    const { combat, space } = this;
    return combat.action(ctx, `Move: ${spell}`, async (child) => {
      const moves = this.spells[spell]?.lasting?.moves;
      if (!moves) throw new Error(`"${spell}" does not move`);
      const [key] = this.areasOf(child.value, id, spell);
      if (key === undefined) {
        return child.refuse({ code: 'combat.no-area', detail: { spell } });
      }
      const zone = areaIn(child.value, key).zone as Exclude<
        Zone,
        { shape: 'emanation' }
      >;
      const { x, y, elevation = zone.elevation } = to;
      const feet =
        SQUARE *
        Math.max(Math.abs(x - zone.origin.x), Math.abs(y - zone.origin.y));
      if (feet > moves.feet) {
        child.refuse({
          code: 'combat.too-far',
          detail: { feet, max: moves.feet },
        });
      }
      valueOf(
        child,
        moves.cost === 'action'
          ? await combat.magic(child, id)
          : await combat.spend(child, id, moves.cost),
      );
      await space.areas.move(child, key, {
        ...zone,
        origin: { x, y },
        elevation,
      });
    });
  }

  /** Ends a spell that lasts, with what it left on the map. */
  dismiss(ctx: Context<C>, id: string, spell: string): Promise<Result<void>> {
    return this.combat.action(ctx, `Dismiss: ${spell}`, async (child) => {
      valueOf(child, await this.magic.dismiss(child, id, spell));
      for (const key of this.areasOf(child.value, id, spell)) {
        this.space.areas.end(child, key);
      }
    });
  }

  /** Makes the area of a spell act at its moments. */
  private register(id: string, lasting: Lasting): void {
    const { limit, on = [], unavoidable } = lasting;
    this.space.areas.register({
      id,
      on: on.filter((moment) => moment !== 'appear'),
      ...(limit && { limit }),
      affect: async (ctx, area, target) => {
        const cover = creaturesIn(ctx.value, area.zone).find(
          (one) => one.id === target,
        )?.cover;
        const plan = area.data as unknown as CastingPlan;
        const hit = { id: target, ...(cover && { cover }) };
        valueOf(
          ctx,
          await this.magic.affect(ctx, plan, [hit], { unavoidable }),
        );
      },
    });
  }

  /** What a casting leaves on the map; `null` if something dispels it. */
  private leave(
    ctx: Context<C>,
    plan: CastingPlan,
    zone: Zone,
    { side = 'right', spared = [] }: MapCastRequest,
    { targets }: Casting,
  ): string | null {
    const { spell: id, caster: source, level } = plan;
    const spell = this.spells[id];
    const {
      terrain,
      dark,
      light,
      glow,
      dispels,
      inside = null,
      beside,
      limit,
    } = spell.lasting as Lasting;
    const key = this.space.areas.add(ctx, {
      id,
      zone,
      source,
      level,
      until: untilOf(ctx.value, source, spell),
      ...(spell.concentration && { heldBy: source }),
      ...(terrain && { terrain }),
      ...(dark && { dark }),
      ...(light && { light }),
      ...(glow && { glow }),
      ...(dispels !== undefined && { dispels }),
      effect: inside,
      beside:
        beside && zone.shape === 'line' ? besideOf(zone, beside, side) : null,
      spared: [...spared],
      data: { ...plan },
      met: limit === 'turn' ? targets.map((target) => target.id) : [],
    });
    return Object.hasOwn(ctx.value.space.areas, key) ? key : null;
  }

  /** Whether the caster has already lost its concentration on a spell. */
  private isLost(state: SpaceState, id: string, spell: string): boolean {
    return (
      this.spells[spell].concentration === true &&
      concentrationOf(findCombatant(state, id))?.data['on'] !== spell
    );
  }

  private areasOf({ space }: SpaceState, id: string, spell: string): string[] {
    return Object.keys(space.areas).filter(
      (key) => space.areas[key].id === spell && space.areas[key].source === id,
    );
  }

  /** What the map says of a target: how far, behind what, who sees whom. */
  private lineTo(
    state: SpaceState,
    id: string,
    { attack }: Spell,
    target: string | Pick<SpellTarget, 'id' | 'situation'>,
  ): SpellTarget {
    const asked: SpellTarget =
      typeof target === 'string' ? { id: target } : target;
    if (asked.id === id) return { ...asked, distance: 0 };
    const line = { ...asked, ...lineOfAttack(state, id, asked.id) };
    if (attack !== 'ranged' || harassersOf(state, id, asked.id).length === 0) {
      return line;
    }
    const { situation } = asked;
    const disadvantage = [
      ...(situation?.disadvantage ?? []),
      'enemy too close',
    ];
    return { ...line, situation: { ...situation, disadvantage } };
  }
}

/** Whether a spell acts on who is in its area when it is cast. */
const appears = (lasting: Lasting | undefined) =>
  lasting?.on?.includes('appear') ?? true;

/** A place of the map, from what the request names. */
function spotOf(state: SpaceState, at: string | Spot | undefined): Spot {
  if (at === undefined) throw new Error('This area needs a place: `at`');
  if (typeof at !== 'string') return at;
  return { ...centerOf(state, at), elevation: tokenOf(state, at).elevation };
}

function distanceTo(
  state: SpaceState,
  id: string,
  at: MapCastRequest['at'],
): number {
  const { elevation, ...point } = spotOf(state, at);
  return distanceToPoint(state, id, point, elevation);
}

/** To the closest square of an area; 0 for one that is gone. */
function distanceToArea(state: SpaceState, id: string, key: string): number {
  if (!Object.hasOwn(state.space.areas, key)) return 0;
  const { zone } = areaIn(state, key);
  const elevation = zone.shape === 'emanation' ? undefined : zone.elevation;
  return Math.min(
    ...squaresIn(state, zone).map(({ x, y }) =>
      distanceToPoint(state, id, { x: x + 0.5, y: y + 0.5 }, elevation),
    ),
  );
}

/** The area of effect of a casting, on the map. */
function zoneOf(
  state: SpaceState,
  { caster: id, level }: CastingPlan,
  { area, level: base, range }: Spell,
  { at, toward, length = Infinity }: MapCastRequest,
): Zone {
  const {
    shape,
    more = 0,
    width = SQUARE,
    height,
  } = area as NonNullable<Spell['area']>;
  const size =
    (area as NonNullable<Spell['area']>).size + more * (level - base);
  if (shape === 'emanation') return { shape, from: id, distance: size };

  const { elevation = 0, ...spot } = spotOf(state, at);
  const start = () => {
    if (range === 'self') return aim(state, id, spot);
    const origin = originFor(state, id, spot);
    const from = toward === undefined ? centerOf(state, id) : origin;
    const to = toward === undefined ? origin : spotOf(state, toward);
    const direction = { x: to.x - from.x, y: to.y - from.y };
    return { origin, elevation, direction };
  };
  const { direction, ...origin } = start();
  switch (shape) {
    case 'sphere':
      return { shape, radius: size, ...origin };
    case 'cylinder':
      return { shape, radius: size, height: height ?? size, ...origin };
    case 'square':
      return { shape, size, ...origin };
    case 'cube':
      return { shape, size, ...origin, direction };
    case 'cone':
      return { shape, length: size, ...origin, direction };
    case 'line':
      return {
        shape,
        length: Math.min(size, length),
        width,
        ...(height !== undefined && { height }),
        ...origin,
        direction,
      };
  }
}

/** The band along one side of a wall. */
function besideOf(
  wall: Extract<Zone, { shape: 'line' }>,
  width: number,
  side: 'left' | 'right',
): Zone {
  const { origin, direction } = wall;
  const { x, y } = direction;
  const away =
    ((side === 'right' ? 1 : -1) * (wall.width + width)) /
    (2 * SQUARE * Math.hypot(x, y));
  return {
    ...wall,
    width,
    origin: { x: origin.x - y * away, y: origin.y + x * away },
  };
}
