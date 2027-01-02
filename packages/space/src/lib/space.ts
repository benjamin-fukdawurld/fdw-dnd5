import { sizeGap, sizeOf, type Situation } from '@fdw-dnd5/character';
import {
  endOrder,
  findCombatant,
  findWeapon,
  formOf,
  movementCost,
  movementLeft,
  valueOf,
  weaponReach,
  type Aid,
  type Attack,
  type AttackRequest,
  type Combat,
  type CombatRefusal,
  type CombatTest,
  type Combatant,
  type Context,
  type Cost,
  type Damage,
  type ManeuverRequest,
  type Result,
  type SearchSkill,
  type SkillRequest,
  type Threat,
} from '@fdw-dnd5/combat';
import { hasCondition } from '@fdw-dnd5/effects';
import { UNARMED_STRIKE, type Weapon } from '@fdw-dnd5/equipment';
import { after } from '@fdw-kit/pipeline';
import {
  areaCells,
  cellKey,
  sameCell,
  type Cell,
  type Point,
} from '@fdw-tgk/grid';
import { Areas, SPACE_RULES, areaIn } from './areas.js';
import {
  SQUARE,
  areaOf,
  checkElevation,
  closestPlace,
  distanceBetween,
  fitAt,
  groupOf,
  heightsOf,
  isAcross,
  isAlly,
  isFree,
  isTogether,
  isWalled,
  keysIn,
  occupantsAt,
  squaresOf,
  othersOn,
  tilesUnder,
  tokenOf,
  type OnMap,
} from './battlefield.js';
import { canStep, stepTo, type RouteOptions } from './routes.js';
import {
  harassersOf,
  isShaded,
  lineOfAttack,
  sees,
  sightSituation,
  viewOfArea,
  watchersOf,
} from './sight.js';
import type { Battlefield, Moved, Place, SpaceState } from './types.js';
import { centerOf } from './zones.js';

/** What the map answers by itself. */
type Unplaced<T> = Omit<T, 'distance' | 'cover' | 'unseen'>;

/** Chooses the weapon of an opportunity attack, among those that may strike. */
export type Opportunity = (
  weapons: readonly Weapon[],
  attacker: Combatant,
) => Weapon;

/**
 * A fight on a map. It puts `Combat` on a grid: the methods below replace those
 * of the same name, and work out the distances, the cover and who sees whom.
 * The others are still called on `combat`.
 */
export class Space<C extends SpaceState = SpaceState> {
  /** The areas that last on the map. */
  readonly areas: Areas<C>;
  private readonly opportunity: Opportunity;

  constructor(
    readonly combat: Combat<C>,
    { opportunity = ([first]) => first }: { opportunity?: Opportunity } = {},
  ) {
    this.opportunity = opportunity;
    this.areas = new Areas(combat, (ctx, id, at) => this.put(ctx, id, at));
    combat.placement = {
      pushed: async (ctx, { id, by, feet, pull = false }) => {
        const from = typeof by === 'string' ? centerOf(ctx.value, by) : by;
        this.drift(ctx, id, from, feet, pull);
        await this.areas.settle(ctx);
      },
      unseated: (ctx, { id, mount }) => {
        const place = this.beside(ctx.value, id, mount);
        if (place) this.put(ctx, id, place);
      },
      distance: distanceBetween,
      isShaded,
      sees,
      resized: (ctx, id) => this.settle(ctx, id),
      released: (ctx, id) => this.areas.release(ctx, id),
    };
    combat.turn.end.use({
      label: 'Shared space',
      source: SPACE_RULES,
      order: after(endOrder.expire),
      middleware: async (ctx) => {
        await this.crowd(ctx, ctx.value.turn.current as string);
        await ctx.next();
      },
    });
  }

  /** Rolls initiative, as `Combat.begin`, and puts the fight on the map. */
  async begin(
    combatants: readonly Combatant[],
    space: Battlefield,
    situations: Readonly<Record<string, Situation>> = {},
  ): Promise<{ state: SpaceState; initiative: CombatTest[] }> {
    const { state, initiative } = await this.combat.begin(
      combatants,
      situations,
    );
    const placed: SpaceState = { ...state, space };
    for (const { creature, riding } of combatants) {
      const { id } = creature;
      const token = tokenOf(placed, id);
      if (!riding && !isFree(placed, id, token)) {
        throw new Error(`"${id}" cannot be at (${token.x},${token.y})`);
      }
    }
    return { state: placed, initiative };
  }

  /**
   * Moves a creature along a path, square by square, as `findRoute` gives it.
   * Nothing happens if the path is not possible. An enemy whose reach it leaves
   * is offered an opportunity attack, which may stop it on the way, and so may
   * an area it comes into: what it has done until there stays done.
   */
  async move(
    ctx: Context<C>,
    id: string,
    path: readonly Place[],
    options: RouteOptions = {},
  ): Promise<Moved> {
    const moved: Moved = { path: [], attacks: [], refusal: null };
    const refusal = await this.checkPath(ctx, id, path, options);
    if (refusal) return { ...moved, refusal };
    for (const place of path) {
      const from = tokenOf(ctx.value, id);
      const attacks = await this.provoke(ctx, id, [place]);
      moved.attacks.push(...attacks);
      const shifted = this.checkShift(ctx.value, id, from, attacks);
      if (shifted) return { ...moved, refusal: shifted };
      const step = stepTo(ctx.value, id, from, place, options);
      const run = step.refusal
        ? null
        : await this.combat.move(ctx, id, SQUARE, {
            ...options,
            difficult: step.difficult,
          });
      if (run?.status !== 'success') {
        return { ...moved, refusal: run ? run.reason : step.refusal };
      }
      this.put(ctx, id, place);
      if (options.dragging !== undefined) this.drag(ctx, id, options.dragging);
      this.loosen(ctx, id);
      moved.path.push(place);
      const wasProne = isProne(ctx.value, id);
      await this.areas.settle(ctx);
      if (moved.path.length === path.length) break;
      if (!wasProne && isProne(ctx.value, id)) {
        return { ...moved, refusal: { code: 'combat.prone', detail: { id } } };
      }
      // Carried away, or up in the air.
      const { x, y, elevation } = tokenOf(ctx.value, id);
      const isThere =
        sameCell({ x, y }, place) && elevation === (place.elevation ?? 0);
      if (!isThere) {
        return { ...moved, refusal: { code: 'combat.blocked', detail: place } };
      }
    }
    return moved;
  }

  /**
   * A long jump in a straight line, over a difficult terrain but not through a
   * wall. The check is that of a landing in a difficult terrain.
   */
  async jump(
    ctx: Context<C>,
    id: string,
    to: Cell,
    options: { running?: boolean; situation?: Situation } = {},
  ): Promise<Moved & { landing: CombatTest | null }> {
    const from = tokenOf(ctx.value, id);
    const { elevation } = from;
    const way = { x: to.x - from.x, y: to.y - from.y };
    const path = straight(from, way).map((cell) => ({ ...cell, elevation }));
    const moved = { path: [], attacks: [], landing: null };
    const jump = {
      ...options,
      kind: 'long' as const,
      feet: path.length * SQUARE,
    };
    const refusal =
      this.checkSteps(ctx.value, id, path).refusal ??
      (await this.rehearse(ctx, (child) => this.combat.jump(child, id, jump)));
    if (refusal) return { ...moved, refusal };

    const attacks = await this.provoke(ctx, id, path);
    const shifted = this.checkShift(ctx.value, id, from, attacks);
    if (shifted) return { ...moved, attacks, refusal: shifted };
    const run = await this.combat.jump(ctx, id, {
      ...jump,
      difficult: tilesUnder(ctx.value, id, to).some(({ difficult }) =>
        Boolean(difficult),
      ),
    });
    if (run.status === 'failure') {
      return { ...moved, attacks, refusal: run.reason };
    }
    // Over what is on the ground, but through the rest.
    for (const { x, y } of path.slice(0, -1)) {
      this.put(ctx, id, { x, y, elevation: elevation + SQUARE });
    }
    this.put(ctx, id, { ...to, elevation });
    this.loosen(ctx, id);
    await this.areas.settle(ctx);
    return { path, attacks, refusal: null, landing: run.value };
  }

  /**
   * Makes a creature appear elsewhere, or in the closest free place, without
   * provoking anyone. It leaves its mount, and takes along who rides it.
   * `within` is how far it can go, in feet, and `sight` asks it to see where.
   * It stays there when it fails to leave a magical cage.
   */
  teleport(
    ctx: Context<C>,
    id: string,
    to: Place,
    {
      within = Infinity,
      sight = false,
    }: { within?: number; sight?: boolean } = {},
  ): Promise<Result<Place>> {
    checkElevation(to.elevation ?? 0);
    return this.combat.action(ctx, 'Teleport', async (child) => {
      const from = tokenOf(child.value, id);
      const far = (place: Place) =>
        SQUARE *
        Math.max(
          Math.abs(place.x - from.x),
          Math.abs(place.y - from.y),
          Math.abs((place.elevation ?? 0) - from.elevation) / SQUARE,
        );
      const feet = far(to);
      if (feet > within) {
        child.refuse({ code: 'combat.too-far', detail: { feet, max: within } });
      }
      this.checkAnchors(child, from, to);
      if (!(await this.slipsOut(child, id, from, to))) return from;
      const area = { x: to.x, y: to.y, size: 1 };
      if (sight && !viewOfArea(child.value, id, area, feet)) {
        return this.block(child, to);
      }
      this.combat.change(child, id, (value) =>
        value.riding ? { ...value, riding: null } : value,
      );
      const place = closestPlace(
        child.value,
        id,
        to,
        (at) => far(at) <= within && anchorOf(child.value, from, at) === null,
      );
      if (!place) return this.block(child, to);
      this.put(child, id, place);
      this.loosen(child, id);
      await this.areas.settle(child);
      return place;
    });
  }

  /**
   * Takes those who stand in the walls that have just appeared out of them, to
   * the closest free place that `accept` allows, or any other. Gives who moved.
   */
  clear(ctx: Context<C>, accept?: (place: Place) => boolean): string[] {
    const { space, combatants } = ctx.value;
    const caught = othersOn(ctx.value).filter(
      (id) =>
        !combatants[id].riding &&
        areaCells(areaOf(ctx.value, id)).some((cell) => isWalled(space, cell)),
    );
    for (const id of caught) {
      const at = tokenOf(ctx.value, id);
      const place =
        closestPlace(ctx.value, id, at, accept) ??
        closestPlace(ctx.value, id, at);
      if (place) this.put(ctx, id, place);
      this.loosen(ctx, id);
    }
    return caught;
  }

  /**
   * Takes those who stand across the border of an area that has just closed out
   * of it. Gives who moved.
   */
  expel(ctx: Context<C>, key: string): string[] {
    const area = areaIn(ctx.value, key);
    const caught = othersOn(ctx.value).filter(
      (id) =>
        !findCombatant(ctx.value, id).riding && isAcross(ctx.value, id, area),
    );
    const squares = keysIn(area.squares);
    for (const id of caught) {
      const at = tokenOf(ctx.value, id);
      const place = closestPlace(ctx.value, id, at, (other) =>
        areaCells(areaOf(ctx.value, id, other)).every(
          (cell) => !squares.has(cellKey(cell)),
        ),
      );
      if (place) this.put(ctx, id, place);
      this.loosen(ctx, id);
    }
    return caught;
  }

  /**
   * Makes a creature fall upward, with those who ride it, until its head is at a
   * height, in feet, or against the ceiling, which hurts as a floor does.
   */
  rise(ctx: Context<C>, id: string, to: number): Promise<Result<void>> {
    return this.combat.action(ctx, 'Rise', async (child) => {
      const { ceiling = Infinity } = child.value.space;
      const token = tokenOf(child.value, id);
      const { low, high } = heightsOf(child.value, id);
      const top = SQUARE * Math.floor(Math.min(to, ceiling) / SQUARE);
      const feet = top - high;
      if (feet <= 0) return;
      const risen = groupOf(child.value, id);
      const at = { ...token, elevation: low + feet };
      this.put(child, id, closestPlace(child.value, id, at) ?? at);
      this.loosen(child, id);
      if (ceiling <= to) {
        await this.eachOf(risen, async (who) =>
          valueOf(child, await this.combat.fall(child, who, feet)),
        );
      }
      await this.areas.settle(child);
    });
  }

  /**
   * Makes a creature fall to the floor, or down to an elevation, with those who
   * ride it. For a flying creature, `staysAloft` says when.
   */
  fall(
    ctx: Context<C>,
    id: string,
    {
      to = 0,
      ...options
    }: { to?: number; liquid?: boolean; situation?: Situation } = {},
  ): Promise<Result<Damage | null>> {
    checkElevation(to);
    return this.combat.action(ctx, 'Fall', async (child) => {
      const token = tokenOf(child.value, id);
      const feet = Math.max(0, token.elevation - to);
      if (feet === 0) return null;
      const landing = { ...token, elevation: to };
      const fallen = groupOf(child.value, id);
      this.put(child, id, closestPlace(child.value, id, landing) ?? landing);
      this.loosen(child, id);
      const [damage] = await this.eachOf(fallen, async (who) =>
        valueOf(child, await this.combat.fall(child, who, feet, options)),
      );
      await this.areas.settle(child);
      return damage;
    });
  }

  /** Gets on a creature within 5 feet, and moves into its space. */
  mount(
    ctx: Context<C>,
    id: string,
    mount: string,
    options: { controlled?: boolean } = {},
  ): Promise<Result<C>> {
    return this.combat.action(ctx, 'Mount', async (child) => {
      this.checkClose(child, id, mount);
      const run = await this.combat.mount(child, id, mount, options);
      const mounted = valueOf(child, run);
      this.put(child, id, tokenOf(child.value, mount));
      this.loosen(child, id);
      await this.areas.settle(child);
      return mounted;
    });
  }

  /** Gets off its mount, on a free square within 5 feet. */
  dismount(ctx: Context<C>, id: string, to?: Cell): Promise<Result<Place>> {
    return this.combat.action(ctx, 'Dismount', async (child) => {
      const { riding } = findCombatant(child.value, id);
      const { elevation } = tokenOf(child.value, id);
      valueOf(child, await this.combat.dismount(child, id));
      const mount = riding?.mount as string;
      const place = this.beside(child.value, id, mount, to);
      if (!place) {
        return this.block(child, to ?? tokenOf(child.value, id));
      }
      this.put(child, id, place);
      await this.areas.settle(child);
      return { ...place, elevation };
    });
  }

  /** An attack: see `Combat.attack`, the map gives the rest. */
  attack(
    ctx: Context<C>,
    request: Unplaced<AttackRequest>,
  ): Promise<Result<Attack>> {
    const { attacker, target, extra } = request;
    return this.combat.action(ctx, 'Attack', async (child) => {
      const { budget } = findCombatant(child.value, attacker);
      // On a second creature, next to the first one.
      if (extra === 'cleave' && budget.cleave) {
        this.checkClose(child, budget.cleave.target, target);
      }
      const line = lineOfAttack(child.value, attacker, target);
      const disadvantage = [...(request.situation?.disadvantage ?? [])];
      if (this.isHarassed(child.value, request, line.distance)) {
        disadvantage.push('enemy too close');
      }
      const run = await this.combat.attack(child, {
        ...request,
        ...line,
        situation: { ...request.situation, disadvantage },
      });
      return valueOf(child, run);
    });
  }

  grapple(
    ctx: Context<C>,
    request: Unplaced<ManeuverRequest>,
  ): Promise<Result<CombatTest>> {
    const { attacker, target } = request;
    const distance = distanceBetween(ctx.value, attacker, target);
    return this.combat.grapple(ctx, { ...request, distance });
  }

  /** The target moves by itself on the map when it is pushed. */
  shove(
    ctx: Context<C>,
    request: Unplaced<ManeuverRequest> & { effect: 'prone' | 'push' },
  ): Promise<Result<CombatTest>> {
    const { attacker, target } = request;
    const distance = distanceBetween(ctx.value, attacker, target);
    return this.combat.shove(ctx, { ...request, distance });
  }

  /** The Help action; within 5 feet of the enemy, against one. */
  help(ctx: Context<C>, id: string, aid: Aid, cost?: Cost): Promise<Result<C>> {
    return this.combat.action(ctx, 'Help', async (child) => {
      if ('target' in aid) this.checkClose(child, id, aid.target);
      return valueOf(child, await this.combat.help(child, id, aid, cost));
    });
  }

  /** First aid, within 5 feet. */
  firstAid(
    ctx: Context<C>,
    id: string,
    target: string,
    options: { cost?: Cost; situation?: Situation } = {},
  ): Promise<Result<CombatTest>> {
    return this.combat.action(ctx, 'First aid', async (child) => {
      this.checkClose(child, id, target);
      const run = await this.combat.firstAid(child, id, target, options);
      return valueOf(child, run);
    });
  }

  /** The Hide action, out of the sight of every enemy. */
  hide(
    ctx: Context<C>,
    id: string,
    options: { cost?: Cost; situation?: Situation } = {},
  ): Promise<Result<CombatTest>> {
    return this.combat.action(ctx, 'Hide', async (child) => {
      const [by] = watchersOf(child.value, id);
      if (by !== undefined) {
        child.refuse({ code: 'combat.in-sight', detail: { by } });
      }
      return valueOf(child, await this.combat.hide(child, id, options));
    });
  }

  /**
   * The Search action. To find a creature with perception, the light and the
   * obstacles count, unless `sight` is `false`: it is heard, or smelled.
   */
  search(
    ctx: Context<C>,
    id: string,
    {
      sight = true,
      ...request
    }: SkillRequest<SearchSkill> & { target?: string; sight?: boolean },
  ): Promise<Result<CombatTest>> {
    const { target, skill, situation } = request;
    if (!sight || target === undefined || skill !== 'perception') {
      return this.combat.search(ctx, id, request);
    }
    const { disadvantage = [], ...rest } = sightSituation(
      ctx.value,
      id,
      target,
    );
    return this.combat.search(ctx, id, {
      ...request,
      situation: {
        ...rest,
        ...situation,
        disadvantage: [...(situation?.disadvantage ?? []), ...disadvantage],
      },
    });
  }

  /**
   * Puts a creature somewhere, with those who ride it. No rule applies, but the
   * areas it comes into act on it at the next `areas.settle`.
   */
  put(ctx: Context<C>, id: string, { x, y, elevation = 0 }: Place): void {
    checkElevation(elevation);
    const moved = groupOf(ctx.value, id);
    ctx.update((draft) => {
      const { tokens } = (draft as SpaceState).space;
      for (const who of moved) Object.assign(tokens[who], { x, y, elevation });
    });
    this.areas.follow(ctx, moved);
  }

  /** What keeps a creature from following a path; `null` if nothing does. */
  private async checkPath(
    ctx: Context<C>,
    id: string,
    path: readonly Place[],
    options: RouteOptions,
  ): Promise<CombatRefusal | null> {
    const state = ctx.value;
    const { refusal, terrains } = this.checkSteps(state, id, path, options);
    if (refusal || path.length === 0) return refusal;
    const refused = await this.rehearse(ctx, (child) =>
      this.combat.move(child, id, SQUARE, options),
    );
    if (refused) return refused;
    const costs = terrains.map((difficult) =>
      movementCost(state, id, SQUARE, { ...options, difficult }),
    );
    const { speed } = costs[0];
    const needed = costs.reduce((sum, cost) => sum + cost.needed, 0);
    const left = movementLeft(findCombatant(state, id), speed);
    return needed > left
      ? { code: 'combat.no-movement', detail: { needed, left } }
      : null;
  }

  /**
   * Why an action would be refused, without doing it: nobody is provoked by a
   * move that cannot start.
   */
  private async rehearse(
    ctx: Context<C>,
    fn: (child: Context<C>) => Promise<Result<unknown>>,
  ): Promise<CombatRefusal | null> {
    let refusal: CombatRefusal | null = null;
    await this.combat.action(ctx, 'Rehearse', async (child) => {
      const run = await fn(child);
      if (run.status === 'failure') refusal = run.reason;
      child.refuse({ code: 'combat.prevented', detail: { by: 'rehearsal' } });
    });
    return refusal;
  }

  /** Stops a move when an opportunity attack has pushed the creature. */
  private checkShift(
    state: OnMap,
    id: string,
    from: Cell,
    attacks: readonly Attack[],
  ): CombatRefusal | null {
    if (sameCell(from, tokenOf(state, id))) return null;
    const by = attacks[attacks.length - 1].request.attacker;
    return { code: 'combat.prevented', detail: { by } };
  }

  /** Whether each step is possible, and the last one a place to stay. */
  private checkSteps(
    state: OnMap,
    id: string,
    path: readonly Place[],
    options: RouteOptions = {},
  ): { refusal: CombatRefusal | null; terrains: (boolean | number)[] } {
    let from: Place = tokenOf(state, id);
    const terrains: (boolean | number)[] = [];
    for (const place of path) {
      const step = stepTo(state, id, from, place, options);
      if (step.refusal) return { refusal: step.refusal, terrains };
      terrains.push(step.difficult);
      from = place;
    }
    const [by] = path.length > 0 ? occupantsAt(state, id, from) : [];
    return {
      refusal:
        by === undefined ? null : { code: 'combat.occupied', detail: { by } },
      terrains,
    };
  }

  /** Offers an opportunity attack to those whose reach a path leaves. */
  private provoke(
    ctx: Context<C>,
    id: string,
    path: readonly Place[],
  ): Promise<Attack[]> {
    const state = ctx.value;
    const threats = othersOn(state, id).flatMap((attacker): Threat[] => {
      if (isAlly(state, id, attacker) || isTogether(state, id, attacker)) {
        return [];
      }
      const watcher = findCombatant(state, attacker);
      const before = distanceBetween(state, id, attacker);
      const farthest = Math.max(
        ...path.map((place) => distanceBetween(state, id, attacker, place)),
      );
      const weapons = strikesOf(watcher).filter((weapon) => {
        const reach = weaponReach(weapon);
        return before <= reach && farthest > reach;
      });
      if (weapons.length === 0) return [];
      const weapon = this.opportunity(weapons, watcher).id;
      return [{ attacker, weapon, ...lineOfAttack(state, attacker, id) }];
    });
    return this.combat.leaveReach(ctx, id, threats);
  }

  /** Shifts a creature straight away from a point, or towards it. */
  private drift(
    ctx: Context<C>,
    id: string,
    from: Point,
    feet: number,
    pull: boolean,
  ): void {
    const center = centerOf(ctx.value, id);
    const sign = pull ? -1 : 1;
    const way = {
      x: sign * (center.x - from.x),
      y: sign * (center.y - from.y),
    };
    const longest = Math.max(Math.abs(way.x), Math.abs(way.y));
    if (longest === 0) return;
    const token = tokenOf(ctx.value, id);
    const { elevation } = token;
    // Not beyond the point it is pulled to.
    const steps = Math.min(
      Math.floor(feet / SQUARE),
      pull ? Math.floor(longest) : Infinity,
    );
    let last: Place = token;
    // One at a time, for the areas on the way.
    for (const cell of straight(token, way, steps)) {
      const place = { ...cell, elevation };
      if (
        !canStep(ctx.value, id, last, place) ||
        occupantsAt(ctx.value, id, place).length > 0
      ) {
        break;
      }
      this.put(ctx, id, place);
      last = place;
    }
    if (!sameCell(last, token)) this.loosen(ctx, id);
  }

  /** Brings a grappled creature back next to who drags it. */
  private drag(ctx: Context<C>, id: string, dragged: string): void {
    const state = ctx.value;
    if (distanceBetween(state, dragged, id) <= SQUARE) return;
    const place = closestPlace(
      state,
      dragged,
      { ...tokenOf(state, dragged), elevation: tokenOf(state, id).elevation },
      (at) => distanceBetween(state, dragged, id, at) <= SQUARE,
    );
    if (place) this.put(ctx, dragged, place);
  }

  /**
   * Ends the grapples between creatures that are now too far apart: beyond 5
   * feet, or the `reach` in the data of the effect.
   */
  private loosen(ctx: Context<C>, moved: string): void {
    const group = groupOf(ctx.value, moved);
    for (const id of othersOn(ctx.value)) {
      for (const { conditions, source, data } of findCombatant(ctx.value, id)
        .effects) {
        if (
          source === null ||
          !conditions.includes('grappled') ||
          !(group.includes(id) || group.includes(source)) ||
          !Object.hasOwn(ctx.value.space.tokens, source)
        ) {
          continue;
        }
        const reach =
          typeof data['reach'] === 'number' ? data['reach'] : SQUARE;
        if (distanceBetween(ctx.value, id, source) > reach) {
          this.combat.release(ctx, source, id);
        }
      }
    }
  }

  /** Who ends its turn in the space of another one falls prone. */
  private async crowd(ctx: Context<C>, id: string): Promise<void> {
    const combatant = findCombatant(ctx.value, id);
    const { dead, riding } = combatant;
    const form = formOf(combatant);
    if (dead || riding || sizeOf(form) === 'tiny') return;
    const isCrowded = occupantsAt(ctx.value, id, tokenOf(ctx.value, id)).some(
      (other) => sizeGap(form, formOf(findCombatant(ctx.value, other))) <= 0,
    );
    if (isCrowded) await this.combat.knockProne(ctx, id);
  }

  /** Finds the room for the new size of a creature, over where it stands. */
  private settle(ctx: Context<C>, id: string): boolean {
    const { value } = ctx;
    const combatant = findCombatant(value, id);
    // On its mount, it has no space of its own.
    if (combatant.riding) return true;
    const token = tokenOf(value, id);
    const form = formOf(combatant);
    const size = squaresOf(form);
    const place = closestPlace(value, id, token, ({ x, y }) => {
      const [dx, dy] = [token.x - x, token.y - y];
      return (
        Math.min(dx, dy) >= 0 &&
        Math.max(dx, dy) < size &&
        fitAt(value.space, sizeOf(form), { x, y })?.narrow === false
      );
    });
    if (!place) return false;
    this.put(ctx, id, place);
    this.loosen(ctx, id);
    return true;
  }

  /** A free place within 5 feet of a creature, the closest to `near`. */
  private beside(
    state: OnMap,
    id: string,
    other: string,
    near?: Cell,
  ): Place | null {
    const { elevation } = tokenOf(state, id);
    const isClose = (at: Place) =>
      distanceBetween(state, id, other, at) <= SQUARE;
    if (!near) return closestPlace(state, id, tokenOf(state, id), isClose);
    const place = { x: near.x, y: near.y, elevation };
    return isClose(place) && isFree(state, id, place) ? place : null;
  }

  /** Whether another enemy than the target hinders a shot. */
  private isHarassed(
    state: OnMap,
    { attacker, target, weapon }: Unplaced<AttackRequest>,
    distance: number,
  ): boolean {
    const used = findWeapon(findCombatant(state, attacker), weapon);
    if (!used.ranged && distance <= weaponReach(used)) return false;
    return harassersOf(state, attacker, target).length > 0;
  }

  /** Whether a creature gets out of the cages that hold who teleports. */
  private async slipsOut(
    ctx: Context<C>,
    id: string,
    from: Cell,
    to: Cell,
  ): Promise<boolean> {
    for (const { escape, squares } of Object.values(ctx.value.space.areas)) {
      if (!escape) continue;
      const [isFrom, isTo] = [from, to].map((cell) =>
        keysIn(squares).has(cellKey(cell)),
      );
      if (!isFrom || isTo) continue;
      const save = valueOf(ctx, await this.combat.save(ctx, id, escape));
      if (!save.result?.success) return false;
    }
    return true;
  }

  private checkAnchors(ctx: Context<C>, from: Place, to: Place): void {
    const by = anchorOf(ctx.value, from, to);
    if (by !== null) {
      ctx.refuse({ code: 'combat.prevented', detail: { by } });
    }
  }

  private checkClose(ctx: Context<C>, a: string, b: string): void {
    const distance = distanceBetween(ctx.value, a, b);
    if (distance <= SQUARE) return;
    ctx.refuse({
      code: 'combat.out-of-range',
      detail: { distance, max: SQUARE },
    });
  }

  private block(ctx: Context<C>, { x, y }: Cell): never {
    return ctx.refuse({ code: 'combat.blocked', detail: { x, y } });
  }

  private async eachOf<T>(
    ids: readonly string[],
    fn: (id: string) => Promise<T>,
  ): Promise<T[]> {
    const done: T[] = [];
    for (const id of ids) done.push(await fn(id));
    return done;
  }
}

/** The area that keeps from teleporting between two places, if any. */
function anchorOf(
  { space: { areas } }: OnMap,
  from: Cell,
  to: Cell,
): string | null {
  const found = Object.values(areas).find(({ anchors, squares }) => {
    if (anchors === null) return false;
    const [isFrom, isTo] = [from, to].map((cell) =>
      keysIn(squares).has(cellKey(cell)),
    );
    return isFrom !== isTo && (isTo || anchors === 'both');
  });
  return found?.id ?? null;
}

const isProne = (state: OnMap, id: string) =>
  hasCondition(findCombatant(state, id), 'prone');

/** The melee weapons a creature may strike with at once. */
function strikesOf({ gear, wielded }: Combatant): Weapon[] {
  const ready = gear.weapons.filter(
    ({ id, ranged, properties }) =>
      !ranged && (wielded.includes(id) || properties.includes('natural')),
  );
  return ready.some(({ id }) => id === UNARMED_STRIKE.id)
    ? ready
    : [...ready, UNARMED_STRIKE];
}

/** The squares in a direction, one at a time, up to its end by default. */
function straight(from: Cell, way: Point, steps?: number): Cell[] {
  const longest = Math.max(Math.abs(way.x), Math.abs(way.y));
  const round = (value: number) =>
    Math.sign(value) * Math.round(Math.abs(value));
  return Array.from({ length: steps ?? longest }, (_, index) => ({
    x: from.x + round((way.x * (index + 1)) / longest),
    y: from.y + round((way.y * (index + 1)) / longest),
  }));
}
