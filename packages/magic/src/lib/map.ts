import {
  concentrationOf,
  findCombatant,
  valueOf,
  type Combat,
  type Context,
  type Cost,
  type Result,
  type SpellTarget,
} from '@fdw-dnd5/combat';
import {
  SQUARE,
  aim,
  areaIn,
  centerOf,
  creaturesIn,
  concerns,
  distanceBetween,
  distanceToPoint,
  harassersOf,
  heightsOf,
  isFree,
  lineOfAttack,
  originFor,
  tokenOf,
  type Aim,
  type Origin,
  type Space,
  type SpaceState,
  type Zone,
} from '@fdw-dnd5/space';
import type { CreatureType } from '@fdw-dnd5/character';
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
  Teleport,
} from './types.js';

type Point = Origin['origin'];

/** Of a wall: beside a straight one, or in and out of a round one. */
export type Side = 'left' | 'right' | 'inside' | 'outside';

/** A point of the grid, and how high above the floor. */
export type Spot = Point & { elevation?: number };

/** Whom a spell is cast at; the map knows the rest. */
export type MapTarget = Pick<SpellTarget, 'id' | 'situation' | 'willing'>;

/** How a spell is cast on a map, which knows the distances and the cover. */
export interface MapCastRequest extends Omit<
  CastRequest,
  'targets' | 'distance'
> {
  /** Not for an area. */
  targets?: readonly (string | MapTarget)[];
  /**
   * Where an area starts, or what a cone, a cube or a line from the caster
   * points to: a point, or the middle of a creature.
   */
  at?: string | Spot;
  /** Where a wall or a cube goes from there; away from the caster by default. */
  toward?: string | Point;
  /** Of a wall, in feet: as long as it may be by default. */
  length?: number;
  /**
   * The side that a wall burns, or that it leaves to those it would cut: seen
   * from its origin, the right by default, or the `inside` of a round one.
   */
  side?: Side;
  /** The types of creature that it acts on, for the spells that ask. */
  types?: readonly CreatureType[];
  /** Those within 5 feet whom the caster takes along when it teleports. */
  along?: readonly string[];
  /** Who carries the object that the area starts from. */
  on?: string;
  /** Those that the caster keeps out of it, for the spells that allow it. */
  spared?: readonly string[];
}

/** What a readied spell is released at, on a map. */
export type MapReleaseRequest = Omit<
  MapCastRequest,
  'source' | 'slot' | 'ritual' | 'free' | 'materials' | 'option' | 'weapon'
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
          ? Object.entries(state.space.areas).flatMap(
              ([key, { zone, follows }]) =>
                (zone.shape === 'emanation' ? zone.from : follows?.id) === id
                  ? [key]
                  : [],
            )
          : [],
      spellOf: (state, key) => {
        if (!isOnMap(state) || !Object.hasOwn(state.space.areas, key)) {
          return null;
        }
        const { id, source, level } = areaIn(state, key);
        return level === null ? null : { spell: id, source, level };
      },
      areasOf: (state, id, spell) =>
        isOnMap(state) ? this.areasOf(state, id, spell) : [],
      shields: (state, from, to, level) =>
        isOnMap(state) &&
        Object.values(state.space.areas).some(
          ({ shields, inside }) =>
            shields !== null &&
            level <= shields &&
            inside.includes(to) &&
            !inside.includes(from),
        ),
      end: (ctx, key) => space.areas.end(ctx, key),
      near: (state, id, feet) => {
        if (!isOnMap(state)) return null;
        const zone = { shape: 'emanation' as const, from: id, distance: feet };
        // It bursts at the feet of the first one.
        return [
          { id },
          ...creaturesIn(state, zone).map(({ id: target, cover }) => ({
            id: target,
            ...(cover && { cover }),
          })),
        ];
      },
      attack: (ctx, request) =>
        isOnMap(ctx.value) ? space.attack(ctx, request) : null,
      dispel: (ctx) => {
        if (isOnMap(ctx.value)) space.areas.dispel(ctx);
      },
    };
    for (const [id, { lasting, options = {} }] of Object.entries(spells)) {
      const shapes = [{ lasting }, ...Object.values(options)];
      const found = shapes.find((one) => one.lasting)?.lasting;
      if (found) this.register(id, found);
    }
  }

  /** Casts a spell: see `Magic.cast`, the map gives the rest. */
  cast(
    ctx: Context<C>,
    id: string,
    spell: string,
    request: MapCastRequest = {},
  ): Promise<Result<MapCasting>> {
    const { source, slot, ritual, free, materials, option, weapon } = request;
    const way = { source, slot, ritual, free, materials, option, weapon };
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

  /** Uses again a spell that goes on: see `Magic.again`. */
  again(
    ctx: Context<C>,
    id: string,
    spell: string,
    { option, ...request }: MapReleaseRequest & { option?: string } = {},
  ): Promise<Result<MapCasting>> {
    return this.combat.action(
      ctx,
      `Again on the map: ${spell}`,
      async (child) => {
        const { plan, shape } = this.magic.planAgain(child, id, spell, option);
        return (await this.place(
          child,
          { ...plan, caster: id },
          request,
          (aimed) => this.magic.again(child, id, spell, { ...aimed, option }),
          // What it left is already there.
          { ...shape, lasting: undefined },
        )) as MapCasting;
      },
    );
  }

  /** Finds what a spell reaches, has it cast, and leaves what lasts. */
  private async place(
    ctx: Context<C>,
    plan: CastingPlan,
    request: MapReleaseRequest,
    cast: (aimed: ReleaseRequest) => Promise<Result<Casting | null>>,
    data: Spell = this.magic.shape(ctx.value, plan),
  ): Promise<MapCasting | null> {
    const { caster: id, spell } = plan;
    const { targets, at, aimedAt, spared = [], on } = request;
    const { area, lasting } = data;
    if (on !== undefined && !lasting?.portable) {
      throw new Error(`"${spell}" is carried by nobody`);
    }
    if (spared.length > 0 && !lasting?.spares && !area?.chosen) {
      throw new Error(`"${spell}" spares nobody`);
    }
    if (!area) {
      const aimed =
        aimedAt === undefined
          ? {
              targets: targets?.map((target) =>
                this.lineTo(ctx.value, id, data, target),
              ),
              // An object, where the game says.
              ...(at !== undefined && {
                distance: distanceTo(ctx.value, id, at),
              }),
            }
          : { aimedAt, distance: distanceToArea(ctx.value, id, aimedAt) };
      const casting = valueOf(ctx, await cast(aimed));
      if (
        casting &&
        casting.counteredBy === undefined &&
        !casting.fumbled &&
        data.teleports !== undefined
      ) {
        await this.teleport(ctx, casting, data.teleports, request);
      }
      return casting && { ...casting, zone: null, area: null };
    }

    const place = at ?? on;
    const zone = zoneOf(ctx.value, plan, data, { ...request, at: place });
    const { types } = request;
    if (types && !lasting?.typed) {
      throw new Error(`"${spell}" does not choose who it affects`);
    }
    if (lasting?.typed && !types?.length) {
      throw new Error(`"${spell}" needs the types of who it affects`);
    }
    const chosen = {
      spared: area.others ? [...spared, id] : [...spared],
      types: types && lasting?.typed === true ? [...types] : null,
    };
    const found = appears(lasting)
      ? creaturesIn(ctx.value, zone).filter((one) =>
          concerns(ctx.value, chosen, one.id),
        )
      : [];
    const casting = valueOf(
      ctx,
      await cast({
        targets: found.map(({ id: target, cover }) => ({
          id: target,
          ...(cover && { cover }),
        })),
        distance: data.range === 'self' ? 0 : distanceTo(ctx.value, id, place),
      }),
    );
    if (!casting) return null;
    const key =
      lasting &&
      casting.counteredBy === undefined &&
      !casting.fumbled &&
      !this.isLost(ctx.value, id, data)
        ? this.leave(ctx, plan, zone, request, casting, data)
        : null;
    if (key !== null && lasting?.terrain?.solid) {
      const { side } = request;
      this.space.clear(ctx, (place) => !side || isOnSide(zone, side, place));
      await this.space.areas.settle(ctx);
    }
    return { ...casting, zone, area: key };
  }

  /** Takes the caster elsewhere, and those who come along next to it. */
  private async teleport(
    ctx: Context<C>,
    { caster: id, spell, level }: Casting,
    teleports: number | Teleport,
    { at, along = [] }: MapReleaseRequest,
  ): Promise<void> {
    const {
      feet: within,
      blind = false,
      along: max = 0,
      mishap,
    } = typeof teleports === 'number' ? { feet: teleports } : teleports;
    if (along.length > max) {
      ctx.refuse({
        code: 'combat.too-many-targets',
        detail: { count: along.length, max },
      });
    }
    for (const other of along) {
      const distance = distanceBetween(ctx.value, id, other);
      if (distance > SQUARE) {
        const detail = { distance, max: SQUARE };
        ctx.refuse({ code: 'combat.out-of-range', detail });
      }
    }
    const { x, y, elevation } = spotOf(ctx.value, at);
    const to = { x: Math.floor(x), y: Math.floor(y), elevation };
    if (mishap && !isFree(ctx.value, id, to)) {
      for (const target of [id, ...along]) {
        const mark = { id: spell, level, hit: false };
        const request = { target, spell: mark, parts: [...mishap] };
        valueOf(ctx, await this.combat.damage(ctx, request));
      }
      return;
    }
    const options = { within, sight: !blind };
    valueOf(ctx, await this.space.teleport(ctx, id, to, options));
    for (const other of along) {
      valueOf(
        ctx,
        await this.space.teleport(ctx, other, tokenOf(ctx.value, id)),
      );
    }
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
      if (moves.turns) {
        await this.payMove(child, id, moves.cost);
        const { origin, direction } = aim(child.value, id, to);
        const turned = { ...(zone as Extract<Zone, Aim>), origin, direction };
        await space.areas.move(child, key, turned);
        space.areas.attach(child, key, offsetFrom(child.value, id, turned));
        return;
      }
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
      await this.payMove(child, id, moves.cost);
      await space.areas.move(child, key, {
        ...zone,
        origin: { x, y },
        elevation,
      });
    });
  }

  private async payMove(
    ctx: Context<C>,
    id: string,
    cost: Cost | null,
  ): Promise<void> {
    if (cost === null) return;
    valueOf(
      ctx,
      cost === 'action'
        ? await this.combat.magic(ctx, id)
        : await this.combat.spend(ctx, id, cost),
    );
  }

  /** Ends a spell that lasts, with what it left on the map. */
  dismiss(ctx: Context<C>, id: string, spell: string): Promise<Result<void>> {
    return this.combat.action(ctx, `Dismiss: ${spell}`, async (child) => {
      valueOf(child, await this.magic.dismiss(child, id, spell));
    });
  }

  /** Makes the area of a spell act at its moments. */
  private register(id: string, lasting: Lasting): void {
    const { limit, on = [], unavoidable, damage, worth, single } = lasting;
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
        if (
          single &&
          this.magic.bearersOf(ctx.value, plan.caster, id).length > 0
        ) {
          return;
        }
        const outcomes = valueOf(
          ctx,
          await this.magic.affect(ctx, plan, [hit], { unavoidable, damage }),
        );
        if (
          worth === undefined ||
          !Object.hasOwn(ctx.value.space.areas, area.key)
        )
          return;
        const dealt = outcomes.reduce(
          (sum, one) => sum + (one.damage?.result?.total ?? 0),
          Number(area.data['dealt'] ?? 0),
        );
        if (dealt >= worth) this.space.areas.end(ctx, area.key);
        else this.space.areas.note(ctx, area.key, { dealt });
      },
    });
  }

  /** What a casting leaves on the map; `null` if something dispels it. */
  private leave(
    ctx: Context<C>,
    plan: CastingPlan,
    zone: Zone,
    { side, spared = [], on, types }: MapCastRequest,
    { targets }: Casting,
    spell: Spell,
  ): string | null {
    const { spell: id, caster: source, level } = plan;
    const {
      terrain,
      dark,
      light,
      glow,
      dispels,
      inside = null,
      beside,
      limit,
      sheds,
      binds,
      self,
      follows,
      shields,
      anchors,
      bars,
      besideOn,
      drifts,
      typed,
    } = spell.lasting as Lasting;
    const isBarring = typed === 'barred' && types !== undefined;
    const given: Lasting['inside'] = isBarring
      ? {
          ...inside,
          modifiers: {
            ...inside?.modifiers,
            wardsFrom: {
              types: [...types],
              conditions: ['charmed', 'frightened'],
            },
          },
        }
      : inside;
    const until = untilOf(ctx.value, source, spell);
    if (self) {
      this.combat.apply(ctx, source, {
        ...given,
        ...{ id, source, until, level },
        ...(spell.concentration && { heldBy: source }),
      });
    }
    const carrier = on ?? (follows ? source : undefined);
    const key = this.space.areas.add(ctx, {
      id,
      zone,
      source,
      level,
      until,
      ...(sheds && { sheds }),
      ...(binds && { binds }),
      ...(carrier !== undefined && {
        follows: offsetFrom(ctx.value, carrier, zone),
      }),
      ...(spell.concentration && { heldBy: source }),
      ...(terrain && { terrain }),
      ...(dark && { dark }),
      ...(light && { light }),
      ...(glow && { glow }),
      ...(dispels !== undefined && { dispels }),
      ...(anchors && { anchors }),
      ...(bars && { bars }),
      ...(isBarring && { bars: { types: [...types] } }),
      ...(besideOn && { besideOn }),
      ...(drifts && { drifts }),
      ...(shields !== undefined && {
        shields: shields + level - spell.level,
      }),
      ...(types && !isBarring && { types: [...types] }),
      effect:
        given && spell.definition
          ? {
              ...given,
              data: { ...plan, times: level - spell.level, ...given.data },
            }
          : given,
      beside: beside ? besideOf(zone, beside, side) : null,
      spared: [...spared],
      data: { ...plan },
      met: limit === 'turn' ? targets.map((target) => target.id) : [],
    });
    return Object.hasOwn(ctx.value.space.areas, key) ? key : null;
  }

  /** Whether the caster has already lost its concentration on a spell. */
  private isLost(state: SpaceState, id: string, spell: Spell): boolean {
    return (
      spell.concentration === true &&
      concentrationOf(findCombatant(state, id))?.data['on'] !== spell.id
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
    target: string | MapTarget,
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
  const { zone, squares } = areaIn(state, key);
  const elevation = zone.shape === 'emanation' ? undefined : zone.elevation;
  return Math.min(
    ...squares.map((square) => {
      const [x, y] = square.split(',').map(Number);
      return distanceToPoint(state, id, { x: x + 0.5, y: y + 0.5 }, elevation);
    }),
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
  if (shape === 'emanation' && area?.fixed) {
    const { low, high } = heightsOf(state, id);
    return {
      shape: 'square',
      size: 2 * size + high - low,
      origin: centerOf(state, id),
      elevation: low,
    };
  }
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
    case 'ring':
      return { shape, radius: size, width, height: height ?? size, ...origin };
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

/** How far the origin of a zone is from the middle of who carries it. */
function offsetFrom(state: SpaceState, id: string, zone: Zone) {
  if (zone.shape === 'emanation') return null;
  const { x, y } = centerOf(state, id);
  return { id, x: zone.origin.x - x, y: zone.origin.y - y };
}

/** Whether a square is on one side of a wall. */
function isOnSide(wall: Zone, side: Side, { x, y }: Point): boolean {
  if (wall.shape !== 'line' && wall.shape !== 'ring') return true;
  checkSide(wall, side);
  const [dx, dy] = [x + 0.5 - wall.origin.x, y + 0.5 - wall.origin.y];
  if (wall.shape === 'ring') {
    const isIn = SQUARE * Math.hypot(dx, dy) < wall.radius;
    return isIn === (side === 'inside');
  }
  const { direction } = wall;
  const aside = dy * direction.x - dx * direction.y;
  return side === 'right' ? aside > 0 : aside < 0;
}

function checkSide({ shape }: Zone, side: Side): void {
  const isRound = side === 'inside' || side === 'outside';
  if (isRound !== (shape === 'ring')) {
    throw new Error(`This wall has no "${side}"`);
  }
}

/** The band along one side of a wall, or all around a square. */
function besideOf(
  wall: Zone,
  width: number,
  side: Side = wall.shape === 'ring' ? 'inside' : 'right',
): Zone | null {
  if (wall.shape === 'square') return { ...wall, size: wall.size + 2 * width };
  if (wall.shape === 'ring') {
    checkSide(wall, side);
    const { radius } = wall;
    return side === 'inside'
      ? { ...wall, radius: radius - wall.width, width }
      : { ...wall, radius: radius + width, width };
  }
  if (wall.shape !== 'line') return null;
  checkSide(wall, side);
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
