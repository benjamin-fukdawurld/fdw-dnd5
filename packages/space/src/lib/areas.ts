import {
  endConcentration,
  endEffect,
  endOrder,
  findCombatant,
  hurtOrder,
  isAway,
  startOrder,
  type Combat,
  type Context,
} from '@fdw-dnd5/combat';
import { expireEffects, toTurns } from '@fdw-dnd5/effects';
import { after, before } from '@fdw-kit/pipeline';
import { cellKey, cellsAround, type Point } from '@fdw-tgk/grid';
import {
  SQUARE,
  closestPlace,
  concerns,
  isBarred,
  isQuellable,
  keysIn,
  othersOn,
  tokenOf,
} from './battlefield.js';
import { wallsOf } from './sight.js';
import type {
  AreaInput,
  AreaMoment,
  LastingArea,
  Place,
  SpaceState,
  SweepMoment,
  Zone,
} from './types.js';
import { centerOf, isInZone, squaresIn } from './zones.js';

/** The source of what this package registers. */
export const SPACE_RULES = '@fdw-dnd5/space';

/**
 * What the areas of a name do to a creature. It is code, registered once with
 * `Areas.register`; the state only holds the name.
 */
export interface AreaDefinition<C extends SpaceState = SpaceState> {
  id: string;
  /** When it acts. */
  on: readonly AreaMoment[];
  /**
   * How often on one creature: once per `turn`, whatever the moment, or only
   * the first time it comes in, `entry`. Each time by default.
   */
  limit?: 'entry' | 'turn';
  affect(
    ctx: Context<C>,
    area: LastingArea & { key: string },
    id: string,
    combat: Combat<C>,
  ): void | Promise<void>;
  /** When it acts on all those inside at once. */
  sweeps?: readonly SweepMoment[];
  /** What it does then. An area that has `ended` is no longer on the map. */
  sweep?(
    ctx: Context<C>,
    area: LastingArea & { key: string },
    moment: SweepMoment,
    combat: Combat<C>,
  ): void | Promise<void>;
}

/**
 * The areas that last on the map of a fight, in `space.areas`. `Space` makes
 * one, tells it who moves, and has it act on who comes in.
 */
export class Areas<C extends SpaceState = SpaceState> {
  private readonly definitions = new Map<string, AreaDefinition<C>>();

  /** `put` moves a creature on the map, with those who ride it. */
  constructor(
    private readonly combat: Combat<C>,
    private readonly put: (ctx: Context<C>, id: string, at: Place) => void,
  ) {
    const { start, end } = combat.turn;
    const source = SPACE_RULES;
    start.use({
      label: 'Areas, at the start of a turn',
      source,
      order: after(startOrder.refresh),
      middleware: async (ctx) => {
        this.renew(ctx);
        this.expire(ctx, 'start');
        await this.drift(ctx);
        await this.act(ctx, 'start');
        await this.sweep(ctx, 'source-start');
        await ctx.next();
      },
    });
    end.use({
      label: 'Areas, at the end of a turn',
      source,
      order: before(endOrder.saves),
      middleware: async (ctx) => {
        await this.act(ctx, 'end');
        await this.sweep(ctx, 'source-end');
        this.sink(ctx);
        await ctx.next();
      },
    });
    end.use({
      label: 'End of the areas',
      source,
      order: after(endOrder.expire),
      middleware: async (ctx) => {
        this.expire(ctx, 'end');
        await this.finish(ctx);
        await ctx.next();
      },
    });
    // A wound may end the concentration that held one.
    combat.pipelines.hurt.use({
      label: 'What the areas leave',
      source,
      order: after(hurtOrder.react),
      middleware: async (ctx) => {
        if ('space' in ctx.value) await this.finish(ctx);
        await ctx.next();
      },
    });
  }

  /** Makes the areas of a name act on the creatures. */
  register(definition: AreaDefinition<C>): this {
    if (this.definitions.has(definition.id)) {
      throw new Error(`The area "${definition.id}" is already registered`);
    }
    this.definitions.set(definition.id, definition);
    return this;
  }

  /**
   * Adds an area, and gives its key in `space.areas`. An end in seconds is
   * counted in turns. It does not act on who is already there: that is up to
   * what makes it appear. It may end at once, dispelled by another one.
   */
  add(ctx: Context<C>, input: AreaInput): string {
    const { value } = ctx;
    const { current, round } = value.turn;
    const { id, source = null, until = null } = input;
    const name = source === null ? id : `${id}:${source}`;
    let key = name;
    for (let rank = 2; Object.hasOwn(value.space.areas, key); rank += 1) {
      key = `${name}:${rank}`;
    }
    const area: LastingArea = {
      level: null,
      terrain: {},
      dark: false,
      light: null,
      glow: 0,
      sheds: null,
      follows: null,
      binds: false,
      dispels: null,
      effect: null,
      beside: null,
      besideOn: 'end',
      spared: [],
      types: null,
      bars: null,
      shields: null,
      anchors: null,
      closed: null,
      escape: null,
      quells: false,
      steady: false,
      partOf: null,
      drifts: 0,
      carries: false,
      sinks: 0,
      data: {},
      met: [],
      ...input,
      source,
      until: until && toTurns(until, { id: current as string, round }),
      ...spreadOf(value, input.zone, input.glow),
      inside: [],
      entered: [],
      turns: 0,
      over: false,
    };
    this.edit(ctx, (areas) => {
      areas[key] = area;
    });
    if (isScreen(area)) this.respread(ctx);
    this.compare(ctx, { arriving: key });
    this.dispel(ctx);
    return key;
  }

  /**
   * Moves an area in a straight line, or turns it. It comes into the spaces it
   * goes through. An emanation moves with its creature instead.
   */
  async move(ctx: Context<C>, key: string, zone: Zone): Promise<void> {
    const { zone: from, glow, beside } = areaIn(ctx.value, key);
    if (from.shape === 'emanation' || zone.shape === 'emanation') {
      throw new Error(`"${key}" moves with its creature`);
    }
    const { origin } = zone;
    const way = { x: origin.x - from.origin.x, y: origin.y - from.origin.y };
    const steps = Math.max(1, Math.ceil(Math.max(...absolutes(way))));
    for (let step = 1; step <= steps; step += 1) {
      const left = 1 - step / steps;
      const at = { x: origin.x - left * way.x, y: origin.y - left * way.y };
      this.edit(ctx, (areas) => {
        areas[key].zone = { ...zone, origin: at };
        areas[key].beside = beside && shifted(beside, from.origin, at);
      });
      this.compare(ctx);
      // It may not go through those that it keeps out.
      if (!Object.hasOwn(ctx.value.space.areas, key)) break;
    }
    if (Object.hasOwn(ctx.value.space.areas, key)) {
      const spread = spreadOf(ctx.value, zone, glow);
      this.edit(ctx, (areas) => Object.assign(areas[key], spread));
      this.dispel(ctx);
    }
    await this.settle(ctx);
  }

  /** Makes an area move with a creature from now on; `null` to leave it there. */
  attach(ctx: Context<C>, key: string, follows: LastingArea['follows']): void {
    areaIn(ctx.value, key);
    this.edit(ctx, (areas) => {
      areas[key].follows = follows;
    });
  }

  /** Changes what an area is from now on, for those inside too. */
  change(
    ctx: Context<C>,
    key: string,
    changes: Partial<Pick<AreaInput, 'effect' | 'light' | 'terrain' | 'until'>>,
  ): void {
    const old = areaIn(ctx.value, key);
    if (Boolean(changes.terrain?.solid) !== Boolean(old.terrain.solid)) {
      if (changes.terrain)
        throw new Error('A wall comes and goes with its area');
    }
    const { current, round } = ctx.value.turn;
    const { until } = changes;
    this.edit(ctx, (areas) => {
      Object.assign(areas[key], changes, {
        ...(until && {
          until: toTurns(until, { id: current as string, round }),
        }),
      });
    });
    if (!changes.effect) return;
    for (const id of old.inside) this.give(ctx, areaIn(ctx.value, key), id);
  }

  /** Counts creatures as met in this turn, for an area with a `limit`. */
  meet(ctx: Context<C>, key: string, ids: readonly string[]): void {
    this.edit(ctx, (areas) => {
      areas[key].met = [...new Set([...areas[key].met, ...ids])];
    });
  }

  /** Writes something in the data of an area, for its definition to read. */
  note(ctx: Context<C>, key: string, data: LastingArea['data']): void {
    areaIn(ctx.value, key);
    this.edit(ctx, (areas) => Object.assign(areas[key].data, data));
  }

  /** Moves away from a creature, at the start of its turn, what drifts. */
  private async drift(ctx: Context<C>): Promise<void> {
    const id = ctx.value.turn.current as string;
    for (const [key, { source, drifts, zone }] of entriesOf(ctx.value)) {
      if (
        source !== id ||
        drifts === 0 ||
        zone.shape === 'emanation' ||
        // Ended by what the one before has done.
        !Object.hasOwn(ctx.value.space.areas, key)
      ) {
        continue;
      }
      const { origin } = zone;
      const way = awayFrom(centerOf(ctx.value, id), zone);
      const longest = Math.max(...absolutes(way));
      // Right above who made it, it has no way to go.
      if (longest === 0) continue;
      const walls = wallsOf(ctx.value.space);
      let to = origin;
      for (let step = 1; step <= drifts / SQUARE; step += 1) {
        const next = {
          x: origin.x + Math.round((way.x * step) / longest),
          y: origin.y + Math.round((way.y * step) / longest),
        };
        if (cellsAround(next).every(walls)) break;
        to = next;
      }
      if (to === origin) continue;
      const { inside, carries } = areaIn(ctx.value, key);
      await this.move(ctx, key, { ...zone, origin: to });
      if (!carries) continue;
      for (const carried of inside) {
        this.carry(ctx, carried, { x: to.x - origin.x, y: to.y - origin.y });
      }
      await this.settle(ctx);
    }
  }

  /** Takes a creature along with an area, as far as there is room. */
  private carry(ctx: Context<C>, id: string, way: Point): void {
    // On its mount, it goes with it.
    if (findCombatant(ctx.value, id).riding) return;
    const { x, y, elevation } = tokenOf(ctx.value, id);
    const to = {
      x: x + Math.round(way.x),
      y: y + Math.round(way.y),
      elevation,
    };
    const place = closestPlace(ctx.value, id, to);
    if (place) this.put(ctx, id, place);
  }

  /** What the areas of who plays do to all those inside, at once. */
  private async sweep(
    ctx: Context<C>,
    moment: 'source-start' | 'source-end',
  ): Promise<void> {
    const id = ctx.value.turn.current as string;
    for (const [key, { source }] of entriesOf(ctx.value)) {
      // Ended by what the one before has done.
      if (source !== id || !Object.hasOwn(ctx.value.space.areas, key)) continue;
      if (moment === 'source-start') {
        this.edit(ctx, (areas) => {
          areas[key].turns += 1;
        });
      }
      const area = areaIn(ctx.value, key);
      const definition = this.definitions.get(area.id);
      if (!definition?.sweeps?.includes(moment)) continue;
      await definition.sweep?.(ctx, { ...area, key }, moment, this.combat);
    }
  }

  /** Lowers the waves of who plays. */
  private sink(ctx: Context<C>): void {
    for (const [key, area] of entriesOf(ctx.value)) {
      const { source, sinks, turns, zone } = area;
      const isLower =
        source === ctx.value.turn.current && sinks > 0 && turns > 0;
      if (!isLower || zone.shape !== 'line') continue;
      const height = (zone.height ?? zone.width) - sinks;
      if (height <= 0) {
        this.end(ctx, key);
        continue;
      }
      this.edit(ctx, (areas) => {
        areas[key].zone = { ...zone, height };
      });
      this.compare(ctx);
    }
  }

  /** What the areas that have just ended do as they go. */
  async finish(ctx: Context<C>): Promise<void> {
    for (;;) {
      const next = entriesOf(ctx.value).find(([, { over }]) => over);
      if (!next) return;
      const [key, area] = next;
      this.drop(ctx, key);
      const definition = this.definitions.get(area.id);
      await definition?.sweep?.(ctx, { ...area, key }, 'ended', this.combat);
    }
  }

  /** A wall has come or gone: the other areas no longer reach as far. */
  private respread(ctx: Context<C>): void {
    for (const [key, area] of entriesOf(ctx.value)) {
      const { zone, glow, terrain, closed } = area;
      // A wall does not stop itself.
      if (terrain.solid || closed === 'box') continue;
      const spread = spreadOf(ctx.value, zone, glow);
      this.edit(ctx, (areas) => Object.assign(areas[key], spread));
    }
  }

  /** Ends an area, and the concentration that holds it. */
  end(ctx: Context<C>, key: string): void {
    const { heldBy } = areaIn(ctx.value, key);
    if (heldBy !== undefined) endConcentration(this.combat, ctx, heldBy);
    // Unless it went with the concentration.
    if (Object.hasOwn(ctx.value.space.areas, key)) this.close(ctx, key);
  }

  /** Ends the areas that a creature no longer concentrates on. */
  release(ctx: Context<C>, holder: string): void {
    for (const [key, { heldBy }] of entriesOf(ctx.value)) {
      if (heldBy === holder) this.close(ctx, key);
    }
  }

  /** After a move on the map: who is now in what. */
  follow(ctx: Context<C>, moved: readonly string[]): void {
    const all = entriesOf(ctx.value);
    if (all.length === 0) return;
    for (const [key, { zone: from, glow, follows }] of all) {
      const carrier = from.shape === 'emanation' ? from.from : follows?.id;
      if (carrier === undefined || !moved.includes(carrier)) continue;
      let zone = from;
      if (from.shape !== 'emanation' && follows) {
        const { x, y } = centerOf(ctx.value, carrier);
        const { elevation } = tokenOf(ctx.value, carrier);
        const origin = { x: x + follows.x, y: y + follows.y };
        zone = { ...from, origin, elevation };
      }
      const spread = spreadOf(ctx.value, zone, glow);
      this.edit(ctx, (areas) => Object.assign(areas[key], { zone, ...spread }));
    }
    this.compare(ctx, { moved });
    this.dispel(ctx);
  }

  /** Makes the areas act on those that came in since the last time. */
  async settle(ctx: Context<C>): Promise<void> {
    await this.finish(ctx);
    for (;;) {
      const next = entriesOf(ctx.value).find(
        ([, { entered }]) => entered.length > 0,
      );
      if (!next) return;
      const [key, { entered }] = next;
      this.edit(ctx, (areas) => {
        areas[key].entered.shift();
      });
      await this.strike(ctx, key, entered[0], 'enter');
    }
  }

  /** What the areas do to who starts or ends its turn. */
  private async act(ctx: Context<C>, moment: 'start' | 'end'): Promise<void> {
    await this.settle(ctx);
    const id = ctx.value.turn.current as string;
    for (const [key] of entriesOf(ctx.value)) {
      const area = ctx.value.space.areas[key];
      // Ended by what the one before has done.
      if (!area) continue;
      const { inside, beside, besideOn } = area;
      const isBeside = () =>
        moment === besideOn &&
        beside !== null &&
        concerns(ctx.value, area, id) &&
        isInZone(ctx.value, beside, id);
      if (inside.includes(id) || isBeside()) {
        await this.strike(ctx, key, id, moment);
      }
    }
  }

  private async strike(
    ctx: Context<C>,
    key: string,
    id: string,
    moment: AreaMoment,
  ): Promise<void> {
    const area = areaIn(ctx.value, key);
    const definition = this.definitions.get(area.id);
    if (!definition?.on.includes(moment)) return;
    const target = findCombatant(ctx.value, id);
    if (target.dead || isAway(target)) return;
    const { limit } = definition;
    if (limit === 'turn' || (limit === 'entry' && moment === 'enter')) {
      if (area.met.includes(id)) return;
      this.edit(ctx, (areas) => {
        areas[key].met.push(id);
      });
    }
    await definition.affect(ctx, { ...area, key }, id, this.combat);
  }

  /** Counts who has come in and gone out, with what they have inside. */
  private compare(
    ctx: Context<C>,
    {
      arriving,
      moved = [],
      still = false,
    }: {
      arriving?: string;
      moved?: readonly string[];
      /** Nothing has moved: a wall is gone. */
      still?: boolean;
    } = {},
  ) {
    const { combatants, space } = ctx.value;
    const ids = Object.keys(space.tokens).filter((id) => combatants[id]);
    for (const key of Object.keys(space.areas)) {
      const area = ctx.value.space.areas[key];
      // Gone with the one before.
      if (!area) continue;
      const { zone, inside } = area;
      const now = ids.filter(
        (id) =>
          concerns(ctx.value, area, id) &&
          isInZone(ctx.value, zone, id) &&
          !(isQuellable(area) && isInAntimagic(ctx.value, id)),
      );
      const came = now.filter((id) => !inside.includes(id));
      // A barrier does not go through those it keeps out.
      const isNew = !still && key !== arriving;
      if (
        isNew &&
        came.some((id) => !moved.includes(id) && isBarred(ctx.value, area, id))
      ) {
        this.end(ctx, key);
        continue;
      }
      const left = inside.filter((id) => !now.includes(id));
      const stepped = this.definitions.get(area.id)?.on.includes('step')
        ? now.filter((id) => moved.includes(id) && inside.includes(id))
        : [];
      if (stepped.length > 0) {
        this.edit(ctx, (areas) => {
          areas[key].entered.push(...stepped);
        });
      }
      if (came.length === 0 && left.length === 0) continue;
      this.edit(ctx, (areas) => {
        areas[key].inside = now;
        // It appears around those who are there.
        if (isNew) areas[key].entered.push(...came);
      });
      for (const id of left) this.leave(ctx, area, id);
      for (const id of came) this.give(ctx, area, id);
    }
  }

  /** What a creature has as long as it is inside. */
  private give(ctx: Context<C>, area: LastingArea, id: string): void {
    const { id: name, source, heldBy, effect } = area;
    if (!effect) return;
    this.combat.apply(ctx, id, {
      ...effect,
      id: name,
      source,
      ...(heldBy !== undefined && { heldBy }),
    });
  }

  /** Ends what a creature had inside, unless another such area gives it. */
  private leave(ctx: Context<C>, area: LastingArea, id: string): void {
    const { id: name, source, effect, binds } = area;
    if (!effect && !binds) return;
    const isStillIn = entriesOf(ctx.value).some(
      ([, other]) =>
        other.id === name &&
        other.source === source &&
        other.inside.includes(id),
    );
    if (isStillIn) return;
    this.combat.change(ctx, id, (value) => endEffect(value, name, source));
  }

  /** Ends an area, or only marks it until `finish` if it has more to do. */
  private close(ctx: Context<C>, key: string): void {
    const { id, over } = areaIn(ctx.value, key);
    if (over) return;
    if (!this.definitions.get(id)?.sweeps?.includes('ended')) {
      return this.drop(ctx, key);
    }
    this.edit(ctx, (areas) => {
      Object.assign(areas[key], { over: true, until: null });
      delete areas[key].heldBy;
    });
  }

  private drop(ctx: Context<C>, key: string): void {
    const area = areaIn(ctx.value, key);
    this.edit(ctx, (areas) => {
      delete areas[key];
    });
    for (const id of area.inside) this.leave(ctx, area, id);
    for (const [other, { partOf }] of entriesOf(ctx.value)) {
      if (partOf === key) this.drop(ctx, other);
    }
    if (isScreen(area)) this.respread(ctx);
    // What an antimagic held off is back.
    if (isScreen(area) || area.quells) this.compare(ctx, { still: true });
  }

  /**
   * Light and darkness made by magic: the stronger one ends the other. To be
   * called when a creature starts to shed the light of a spell; the rest is
   * done by itself.
   */
  dispel(ctx: Context<C>): void {
    const all = entriesOf(ctx.value);
    for (const [key, area] of all) {
      const { dispels, dark, squares } = area;
      if (dispels === null) continue;
      const ended = all.find(
        ([other, target]) =>
          other !== key &&
          target.level !== null &&
          target.level <= dispels &&
          (dark ? target.light !== null || target.sheds : target.dark) &&
          [
            ...target.squares,
            ...target.glowing,
            ...(target.sheds ? litBy(ctx.value, target) : []),
          ].some((square) => keysIn(squares).has(square)),
      );
      if (dark) this.putOut(ctx, keysIn(squares), dispels);
      if (!ended) continue;
      this.end(ctx, ended[0]);
      this.dispel(ctx);
      return;
    }
  }

  /** Ends the spells that make creatures shed light on some squares. */
  private putOut(
    ctx: Context<C>,
    squares: ReadonlySet<string>,
    dispels: number,
  ): void {
    for (const id of othersOn(ctx.value)) {
      for (const effect of findCombatant(ctx.value, id).effects) {
        const { id: name, source, level, heldBy, modifiers } = effect;
        const { sheds } = modifiers;
        if (!sheds || level === undefined || level > dispels) continue;
        const zone: Zone = {
          shape: 'sphere',
          radius: sheds.bright + sheds.dim,
          origin: centerOf(ctx.value, id),
          elevation: tokenOf(ctx.value, id).elevation,
        };
        const lit = squaresIn(ctx.value, zone).map(cellKey);
        if (!lit.some((square) => squares.has(square))) continue;
        if (heldBy !== undefined) endConcentration(this.combat, ctx, heldBy);
        this.combat.change(ctx, id, (value) => endEffect(value, name, source));
      }
    }
  }

  /** What was limited to once in a turn may happen again. */
  private renew(ctx: Context<C>): void {
    for (const [key, { met }] of entriesOf(ctx.value)) {
      if (met.length === 0) continue;
      this.edit(ctx, (areas) => {
        areas[key].met = [];
      });
    }
  }

  private expire(ctx: Context<C>, phase: 'start' | 'end'): void {
    const { current, round } = ctx.value.turn;
    const point = { id: current as string, round, phase };
    for (const [key, area] of entriesOf(ctx.value)) {
      if (expireEffects([area], point).length === 0) this.close(ctx, key);
    }
  }

  private edit(
    ctx: Context<C>,
    fn: (areas: Record<string, LastingArea>) => void,
  ): void {
    ctx.update((draft) => fn((draft as SpaceState).space.areas));
  }
}

const absolutes = ({ x, y }: { x: number; y: number }) => [
  Math.abs(x),
  Math.abs(y),
];

const entriesOf = ({ space }: Pick<SpaceState, 'space'>) =>
  Object.entries(space.areas);

/** An area of the map; throws on an unknown key. */
export function areaIn(
  { space: { areas } }: Pick<SpaceState, 'space'>,
  key: string,
): LastingArea {
  if (!Object.hasOwn(areas, key)) throw new Error(`No area "${key}"`);
  return areas[key];
}

/** Whether an area stops the other ones, as a wall. */
const isScreen = ({ terrain, closed }: LastingArea): boolean =>
  terrain.solid === true || closed === 'box';

/** Whether a creature is where no magic does anything. */
export function isInAntimagic(
  state: Pick<SpaceState, 'combatants' | 'space'>,
  id: string,
): boolean {
  return Object.values(state.space.areas).some(
    ({ quells, zone }) =>
      quells &&
      ((zone.shape === 'emanation' && zone.from === id) ||
        isInZone(state, zone, id)),
  );
}

/** Straight away from a point; a wall goes forward, and not along itself. */
function awayFrom(from: Point, zone: Exclude<Zone, { shape: 'emanation' }>) {
  const { x, y } = zone.origin;
  const way = { x: x - from.x, y: y - from.y };
  if (zone.shape !== 'line') return way;
  const { direction } = zone;
  const side = way.y * direction.x - way.x * direction.y < 0 ? -1 : 1;
  return { x: -side * direction.y, y: side * direction.x };
}

/** The same area, moved as something else is. */
function shifted(zone: Zone, from: Point, to: Point): Zone {
  if (zone.shape === 'emanation') return zone;
  const { x, y } = zone.origin;
  const origin = { x: x + to.x - from.x, y: y + to.y - from.y };
  return { ...zone, origin };
}

/** The squares that the light of an area reaches. */
function litBy(state: SpaceState, { zone, sheds }: LastingArea): string[] {
  if (zone.shape === 'emanation' || !sheds) return [];
  const { origin, elevation } = zone;
  const radius = sheds.bright + sheds.dim;
  const light: Zone = { shape: 'sphere', radius, origin, elevation };
  return squaresIn(state, light).map(cellKey);
}

/** The squares of an area, and those it lights around. */
function spreadOf(
  state: SpaceState,
  zone: Zone,
  glow = 0,
): Pick<LastingArea, 'squares' | 'glowing'> {
  if (glow > 0 && zone.shape !== 'sphere') {
    throw new Error('Only a sphere sheds light around it');
  }
  return {
    squares: squaresIn(state, zone).map(cellKey),
    glowing:
      glow > 0 && zone.shape === 'sphere'
        ? squaresIn(state, { ...zone, radius: zone.radius + glow }).map(cellKey)
        : [],
  };
}
