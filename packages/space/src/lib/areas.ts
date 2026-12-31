import {
  endConcentration,
  endEffect,
  endOrder,
  findCombatant,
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
  concerns,
  isBarred,
  keysIn,
  othersOn,
  tokenOf,
} from './battlefield.js';
import { wallsOf } from './sight.js';
import type {
  AreaInput,
  AreaMoment,
  LastingArea,
  SpaceState,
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
}

/**
 * The areas that last on the map of a fight, in `space.areas`. `Space` makes
 * one, tells it who moves, and has it act on who comes in.
 */
export class Areas<C extends SpaceState = SpaceState> {
  private readonly definitions = new Map<string, AreaDefinition<C>>();

  constructor(private readonly combat: Combat<C>) {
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
        await ctx.next();
      },
    });
    end.use({
      label: 'Areas, at the end of a turn',
      source,
      order: before(endOrder.saves),
      middleware: async (ctx) => {
        await this.act(ctx, 'end');
        await ctx.next();
      },
    });
    end.use({
      label: 'End of the areas',
      source,
      order: after(endOrder.expire),
      middleware: async (ctx) => {
        this.expire(ctx, 'end');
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
      drifts: 0,
      data: {},
      met: [],
      ...input,
      source,
      until: until && toTurns(until, { id: current as string, round }),
      ...spreadOf(value, input.zone, input.glow),
      inside: [],
      entered: [],
    };
    this.edit(ctx, (areas) => {
      areas[key] = area;
    });
    if (area.terrain.solid) this.respread(ctx);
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
      const from = centerOf(ctx.value, id);
      const { origin } = zone;
      const way = { x: origin.x - from.x, y: origin.y - from.y };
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
      if (to !== origin) await this.move(ctx, key, { ...zone, origin: to });
    }
  }

  /** A wall has come or gone: the other areas no longer reach as far. */
  private respread(ctx: Context<C>): void {
    for (const [key, { zone, glow, terrain }] of entriesOf(ctx.value)) {
      // A wall does not stop itself.
      if (terrain.solid) continue;
      const spread = spreadOf(ctx.value, zone, glow);
      this.edit(ctx, (areas) => Object.assign(areas[key], spread));
    }
  }

  /** Ends an area, and the concentration that holds it. */
  end(ctx: Context<C>, key: string): void {
    const { heldBy } = areaIn(ctx.value, key);
    if (heldBy !== undefined) endConcentration(this.combat, ctx, heldBy);
    // Unless it went with the concentration.
    if (Object.hasOwn(ctx.value.space.areas, key)) this.drop(ctx, key);
  }

  /** Ends the areas that a creature no longer concentrates on. */
  release(ctx: Context<C>, holder: string): void {
    for (const [key, { heldBy }] of entriesOf(ctx.value)) {
      if (heldBy === holder) this.drop(ctx, key);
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
        (id) => concerns(ctx.value, area, id) && isInZone(ctx.value, zone, id),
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
      const { id: name, source, heldBy, effect } = area;
      if (!effect) continue;
      for (const id of came) {
        this.combat.apply(ctx, id, {
          ...effect,
          id: name,
          source,
          ...(heldBy !== undefined && { heldBy }),
        });
      }
    }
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

  private drop(ctx: Context<C>, key: string): void {
    const area = areaIn(ctx.value, key);
    this.edit(ctx, (areas) => {
      delete areas[key];
    });
    for (const id of area.inside) this.leave(ctx, area, id);
    if (area.terrain.solid) {
      this.respread(ctx);
      this.compare(ctx, { still: true });
    }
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
      if (expireEffects([area], point).length === 0) this.drop(ctx, key);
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
