import {
  abilityBonus,
  abilityCheck,
  skillCheck,
  type Creature,
  type Situation,
  type Spellcasting,
} from '@fdw-dnd5/character';
import {
  CONCENTRATION,
  attackedOrder,
  canSee,
  combatTest,
  concentrate,
  concentrationOf,
  coverBonus,
  currentArmorClass,
  damageOrder,
  deniedBy,
  endConcentration,
  endEffect,
  exhaust,
  fallOrder,
  findCombatant,
  grantTemporary,
  handsLeft,
  holdsNothing,
  hurtOrder,
  isApart,
  isOutside,
  nextRoundOf,
  passTime,
  removeCondition,
  revive,
  slay,
  stabilize,
  statusOf,
  untilNextTurn,
  valueOf,
  withEffects,
  wither,
  type Attack,
  type Combat,
  type CombatRefusal,
  type CombatState,
  type CombatTest,
  type Combatant,
  type Context,
  type Damage,
  type DamagePart,
  type DamageResult,
  type Dispelled,
  type EffectDefinition,
  type Fall,
  type Result,
  type SpellMark,
  type SpellOutcome,
  type SpellTarget,
} from '@fdw-dnd5/combat';
import { abilityModifier, resolveD20 } from '@fdw-dnd5/core';
import {
  ROUND,
  ask,
  conditionsOf,
  hasCondition,
  isIncapacitated,
  lasting,
  modifiersOf,
  type Until,
  type Modifiers,
} from '@fdw-dnd5/effects';
import { Pipeline, after, defineOrders } from '@fdw-kit/pipeline';
import { parseDice, rollDice, type Dice, type Roller } from '@fdw-tgk/dice';
import {
  isLong,
  leftOf,
  planOf,
  readiedOf,
  resumed,
  roundsOf,
  shapeOf,
  waysOf,
} from './casting.js';
import { findSpell } from './preparation.js';
import { spellSlotsOf } from './slots.js';
import {
  cantripGrowth,
  casterLevel,
  spellAttackTest,
  spellDifficulty,
} from './tests.js';
import type {
  Again,
  AgainRequest,
  CastRequest,
  Casting,
  CastingPlan,
  MagicMap,
  ProduceRequest,
  ReadyRequest,
  ReleaseRequest,
  Spell,
  SpellDamage,
  SpellDeeds,
  SpellDice,
  SpellEffect,
  Spells,
  Trigger,
} from './types.js';

/** The source of the middlewares this package registers. */
export const MAGIC_RULES = '@fdw-dnd5/magic';

/**
 * The steps of a casting: may it be cast, the action it takes, what the others
 * do about it, the slot it uses, what it does. What stops it before `expend`
 * spares the slot.
 */
export const castOrder = defineOrders([
  'check',
  'act',
  'react',
  'expend',
  'resolve',
]);

/** The effect of who has used a slot, until the end of the turn. */
export const SLOT_USED = 'slot-used';

const TOUCH = 5;
/** Of the check that ends a spell of a higher level, before that level. */
const DISPEL_DIFFICULTY = 10;

/** Throws on a spell of the catalog that makes no sense. */
function checkSpell(
  id: string,
  { level, options = {}, from = {}, again, ...spell }: Spell,
) {
  if (!Number.isInteger(level) || level < 0 || level > 9) {
    throw new Error(`Invalid level of "${id}": ${level}`);
  }
  const { trigger, time } = spell;
  const cost = trigger?.on === 'strike' ? 'bonusAction' : 'reaction';
  if (trigger && time !== cost) {
    throw new Error(`"${id}" is no ${cost}`);
  }
  // One with options is always cast with one of them.
  const chosen = Object.values(options);
  const changes = [...Object.values(from), ...(again ? [again] : [])];
  for (const option of chosen.length > 0 ? chosen : [{}]) {
    for (const change of [{}, ...changes]) {
      checkDeeds(id, { ...spell, ...option, ...change });
    }
  }
  for (const deeds of Object.values(again?.options ?? {})) {
    checkDeeds(id, deeds);
  }
}

function checkDeeds(
  id: string,
  { targets, lasting, then, ...spell }: SpellDeeds,
) {
  const { damage = [], healing, temporary, bolsters } = spell;
  const { count = 1 } = targets ?? {};
  if ((!Number.isInteger(count) && count !== Infinity) || count < 1) {
    throw new Error(`Invalid targets of "${id}": ${count}`);
  }
  if (lasting && !spell.area) {
    throw new Error(`"${id}" has no area to last`);
  }
  if (lasting && (spell.area?.count ?? 1) > 1) {
    throw new Error(`"${id}" has several areas to last`);
  }
  // They would be under the same name.
  if (lasting?.inside && spell.effect) {
    throw new Error(`"${id}" has two effects`);
  }
  for (const dice of [...damage, healing, temporary, bolsters]) {
    if (dice) grown(dice, 1);
  }
  if (then) checkDeeds(id, then);
}

/** The same dice, once they have grown a number of times. */
export function accrued(dice: string, more: string, times: number): string {
  const { count, faces, modifier } = grown({ dice, more }, times);
  return `${count}d${faces}${modifier > 0 ? `+${modifier}` : ''}`;
}

/** The dice of a spell once they have grown a number of times. */
function grown({ dice, more }: SpellDice, times: number): Dice {
  const base = parseDice(dice);
  if (more === undefined || times === 0) return base;
  const added = parseDice(more);
  if (added.count > 0 && base.count > 0 && added.faces !== base.faces) {
    throw new Error(`"${more}" does not add to "${dice}"`);
  }
  return {
    count: base.count + times * added.count,
    faces: base.faces || added.faces,
    modifier: base.modifier + times * added.modifier,
  };
}

/**
 * The spells of a fight. It wraps the `Combat` of the game and registers what
 * the spells do as long as they last. Its methods are to be called as those of
 * `Combat`, in a fight or in `Combat.outside`.
 */
export class Magic<C extends CombatState = CombatState> {
  /** On the whole state; the casting is in `pending.casting`. */
  readonly pipeline = new Pipeline<C, CombatRefusal>();
  /** The map of the fight, if there is one. */
  map: MagicMap<C> | null = null;

  constructor(
    readonly combat: Combat<C>,
    readonly spells: Spells,
  ) {
    for (const [id, spell] of Object.entries(spells)) {
      checkSpell(id, spell);
      const { definition, definitions = {} } = spell;
      for (const [name, one] of [
        ...(definition ? [[id, definition] as const] : []),
        ...Object.entries(definitions),
      ]) {
        // It only knows the state of a fight, which that of the game extends.
        combat.register({ ...one, id: name } as EffectDefinition<C>);
      }
    }
    this.registerSteps();
    this.registerReactions();
    this.registerStrikes();
  }

  /**
   * Casts a spell, and gives what it did to each target. A refusal undoes it
   * all. Whether a creature is willing, and what the data does not say, are up
   * to the game.
   *
   * In a fight, a casting of a minute or more takes the Magic action of each
   * turn: call it again, with the same spell, as long as it gives back some
   * actions `left`. It fails if a turn goes by without it, or with the
   * concentration. How it was started then counts, with the targets of the last
   * call.
   */
  cast(
    ctx: Context<C>,
    id: string,
    spell: string,
    request: CastRequest = {},
  ): Promise<Result<Casting>> {
    const { combat } = this;
    return combat.action(ctx, `Cast: ${spell}`, async (child) => {
      const asked = resumed(child.value, id, spell, request);
      const { plan, source } = this.prepare(child, id, spell, asked);
      const left = this.actionsAfter(child.value, plan);
      if (left > 0) return this.goOn(child, plan, left, asked);
      const casting = this.target(child, plan, source, asked);
      this.checkComponents(child, casting, asked);
      return this.run(child, casting);
    });
  }

  /**
   * Readies a spell cast with an action: it is cast now, but held for a
   * reaction, `release`. It is lost at the start of the next turn of the
   * caster, or with its concentration.
   */
  ready(
    ctx: Context<C>,
    id: string,
    spell: string,
    { trigger, ...request }: ReadyRequest,
  ): Promise<Result<Casting>> {
    return this.combat.action(ctx, `Ready: ${spell}`, async (child) => {
      const { plan } = this.prepare(child, id, spell, request);
      if ((this.spells[spell].time ?? 'action') !== 'action') {
        child.refuse({ code: 'combat.not-readied', detail: { spell } });
      }
      const held = { ...plan, readied: trigger, targets: [], outcomes: [] };
      this.checkComponents(child, held, request);
      return this.run(child, held);
    });
  }

  /**
   * Offers its reaction to a creature that holds a readied spell, once what it
   * waits for has happened. Gives what the spell did, or `null` if it holds
   * none or keeps it. See `readiedOf`.
   */
  release(
    ctx: Context<C>,
    id: string,
    request: ReleaseRequest = {},
  ): Promise<Result<Casting | null>> {
    const { combat } = this;
    return combat.action(ctx, 'Release a spell', async (child) => {
      const caster = findCombatant(child.value, id);
      const held = readiedOf(caster);
      if (!held) return null;
      const plan = planOf(held);
      const source = this.sourceOf(child.value, plan);
      const casting = this.target(child, plan, source, request);
      const target = casting.targets[0]?.id;
      if (!(await combat.react(child, id, plan.spell, target))) return null;
      endConcentration(combat, child, id);
      return this.perform(child, casting);
    });
  }

  /**
   * Has a spell take effect at once, without any action, slot or component,
   * whether the creature knows it or not: what a wish or an item does. It uses
   * the `source` of its sheet, the first one by default.
   */
  produce(
    ctx: Context<C>,
    id: string,
    spell: string,
    request: ProduceRequest = {},
  ): Promise<Result<Casting>> {
    return this.combat.action(ctx, `Produce: ${spell}`, async (child) => {
      const plan = this.planProduced(child.value, id, spell, request);
      const source = this.sourceOf(child.value, plan);
      const casting = this.target(child, plan, source, request);
      if (this.spells[spell].concentration) {
        endConcentration(this.combat, child, id);
      }
      return this.perform(child, casting);
    });
  }

  /** What `produce` would cast. Changes nothing. */
  planProduced(
    state: Readonly<C>,
    id: string,
    spellId: string,
    { source: asked, level, option, weapon }: ProduceRequest = {},
  ): CastingPlan {
    const spell = findSpell(this.spells, spellId);
    const { spellcasting = [] } = findCombatant(state, id).creature;
    const source = spellcasting.find(
      (one) => asked === undefined || one.id === asked,
    );
    if (!source) throw new Error(`"${id}" has nothing to cast with`);
    if (level !== undefined && level < spell.level) {
      throw new Error(`"${spellId}" is not of level ${level}`);
    }
    return this.planOn(state, id, spell, source, {
      ...{ option, weapon },
      ...{ level: level ?? spell.level, way: 'free', resource: null },
    });
  }

  /** What a casting does, its time and its cost aside. */
  private async perform(ctx: Context<C>, casting: Casting): Promise<Casting> {
    const { combat } = this;
    const run = await combat.resolve(ctx, 'casting', casting, (inner) =>
      combat.action(inner, `Perform: ${casting.spell}`, async (last) => ({
        ...casting,
        outcomes: await this.resolve(
          last,
          casting,
          this.shape(last.value, casting),
        ),
      })),
    );
    return valueOf(ctx, run);
  }

  /** A casting, step by step. */
  private async run(ctx: Context<C>, casting: Casting): Promise<Casting> {
    const run = await this.combat.resolve(
      ctx,
      'casting',
      casting,
      async (inner): Promise<Result<Casting>> => {
        const done = (await inner.run(
          this.pipeline,
          (value) => value,
        )) as Result<C>;
        if (done.status === 'failure') return done;
        return { ...done, value: done.value.pending.casting as Casting };
      },
    );
    return valueOf(ctx, run);
  }

  /** The Magic actions that a casting still takes after the next one. */
  private actionsAfter(
    state: Readonly<C>,
    { caster, spell: id, way }: CastingPlan,
  ): number {
    if (isOutside(state)) return 0;
    const spell = this.spells[id];
    const left = leftOf(state, caster, id) ?? roundsOf(spell, way);
    return Math.max(0, left - 1);
  }

  /** One more turn of a casting of a minute or more. */
  private async goOn(
    ctx: Context<C>,
    plan: CastingPlan,
    left: number,
    { materials = false }: CastRequest,
  ): Promise<Casting> {
    const { combat } = this;
    const { caster: id, spell: on, source, way, resource } = plan;
    const casting: Casting = { ...plan, left, targets: [], outcomes: [] };
    this.checkComponents(ctx, casting, { materials });
    valueOf(ctx, await combat.magic(ctx, id));
    this.reveal(ctx, casting, this.spells[on]);
    // Another Magic action must follow before the end of its next turn.
    const until: Until = {
      id,
      round: nextRoundOf(ctx.value, id),
      phase: 'end',
    };
    const data = { left, source, way, resource, materials };
    concentrate(combat, ctx, id, { on, until, data });
    return casting;
  }

  /**
   * What a casting would be: at which level, with which slot, and how many
   * Magic actions are `left` after the next one. Refused when the spell cannot
   * be cast that way. Changes nothing.
   */
  plan(
    ctx: Context<C>,
    id: string,
    spell: string,
    request: CastRequest = {},
  ): CastingPlan & { left: number } {
    const asked = resumed(ctx.value, id, spell, request);
    const { plan } = this.prepare(ctx, id, spell, asked);
    return { ...plan, left: this.actionsAfter(ctx.value, plan) };
  }

  /**
   * Does again what a spell already cast does, to other targets: who comes into
   * its area, or ends its turn there. Nothing is paid. `unavoidable` for what
   * then allows no saving throw, `damage` for what then hurts otherwise, and
   * `deeds` for what does something else.
   */
  affect(
    ctx: Context<C>,
    plan: CastingPlan,
    targets: readonly SpellTarget[],
    {
      unavoidable = false,
      damage,
      deeds,
      favored,
    }: {
      unavoidable?: boolean;
      damage?: Spell['damage'];
      /** In place of all that the spell does. */
      deeds?: SpellDeeds;
      favored?: readonly string[];
    } = {},
  ): Promise<Result<SpellOutcome[]>> {
    const shape = this.shape(ctx.value, plan);
    const { save, ...rest } = shape;
    const spell = deeds
      ? { ...bare(shape), ...deeds }
      : {
          ...rest,
          ...(!unavoidable && { save }),
          ...(damage && { damage }),
        };
    const casting = {
      ...plan,
      targets: [...targets],
      outcomes: [],
      ...(favored && { favored: [...favored] }),
    };
    return this.combat.action(ctx, `Affect: ${plan.spell}`, (child) =>
      this.reach(child, casting, spell),
    );
  }

  /** A spell as it is cast, with its option and its level. */
  shape(
    state: Readonly<C>,
    plan: Pick<CastingPlan, 'spell' | 'caster' | 'source' | 'level' | 'option'>,
  ): Spell {
    const spell = findSpell(this.spells, plan.spell);
    const { creature } = findCombatant(state, plan.caster);
    const level =
      spell.level === 0
        ? casterLevel(creature, this.sourceOf(state, plan))
        : plan.level;
    return shapeOf(spell, plan.option, level);
  }

  /**
   * What `again` would do: how the spell was cast, and what it does then.
   * Refused when the creature has no such spell to use. Changes nothing.
   */
  planAgain(
    ctx: Context<C>,
    id: string,
    spell: string,
    option?: string,
  ): {
    plan: CastingPlan;
    shape: Spell;
    targets: string[];
    until: Until | null;
  } {
    const { again } = findSpell(this.spells, spell);
    if (!again) throw new Error(`"${spell}" is not used again`);
    const combatant = findCombatant(ctx.value, id);
    const held = concentrationOf(combatant);
    const ongoing =
      again.by === 'bearer'
        ? combatant.effects.find((one) => one.id === spell)
        : // Not one still being cast, or held for later.
          held?.data['on'] === spell &&
            held.data['spell'] === spell &&
            held.data['readied'] === undefined
          ? held
          : undefined;
    if (!ongoing || ongoing.data['used'] === true) {
      return ctx.refuse({ code: 'combat.no-follow-up', detail: { id } });
    }
    if (!isOutside(ctx.value) && ctx.value.turn.current !== id) {
      ctx.refuse({ code: 'combat.not-its-turn', detail: { id } });
    }
    const { targets = [], ...plan } = ongoing.data as unknown as CastingPlan & {
      targets?: string[];
    };
    const cast = planOf(plan);
    if (option !== undefined) {
      cast.option = chosenOption(this.spells[spell], option);
    }
    const shape = {
      ...this.shape(ctx.value, cast),
      ...again,
      ...again.options?.[cast.option as string],
    };
    return { plan: cast, shape, targets, until: ongoing.until };
  }

  /**
   * Uses again a spell that goes on, as its `again` says: hurls the flame, calls
   * the lightning, moves the curse… For the action that it takes, and no slot.
   */
  again(
    ctx: Context<C>,
    id: string,
    spell: string,
    { option, ...request }: AgainRequest = {},
  ): Promise<Result<Casting>> {
    const { combat } = this;
    return combat.action(ctx, `Again: ${spell}`, async (child) => {
      const { plan, shape, targets, until } = this.planAgain(
        child,
        id,
        spell,
        option,
      );
      const { effect: lasts, again } = this.spells[spell];
      const { cost, same, moves, by, switches, last, ...deeds } =
        again as Again;
      const denied = deniedBy(findCombatant(child.value, id), 'magic');
      if (denied !== null) {
        child.refuse({ code: 'combat.prevented', detail: { by: denied } });
      }
      const bearers = this.bearersOf(child.value, id, spell);
      const from = moves ? bearers : [];
      if (
        from.some(
          (one) => findCombatant(child.value, one).hitPoints.current > 0,
        )
      ) {
        child.refuse({ code: 'combat.no-follow-up', detail: { id } });
      }
      const casting = this.target(
        child,
        // Its bearer acts, with the difficulty of the caster.
        { ...plan, caster: id },
        this.sourceOf(child.value, plan),
        same
          ? {
              // Those that it still holds.
              targets: targets.filter((one) => !lasts || bearers.includes(one)),
            }
          : request,
        shape,
      );
      if (cost === 'action') valueOf(child, await combat.magic(child, id));
      else if (cost !== null) {
        valueOf(child, await combat.spend(child, id, cost));
      } else {
        const effect = by === 'bearer' ? spell : CONCENTRATION;
        combat.change(child, id, (value) =>
          withEffects(
            value,
            value.effects.map((one) =>
              one.id === effect
                ? { ...one, data: { ...one.data, used: true } }
                : one,
            ),
          ),
        );
      }
      const outcomes = await this.reach(
        child,
        casting,
        shape,
        // Unless what it does then lasts in its own way.
        deeds.duration === undefined ? { until } : {},
      );
      if (shape.attack) combat.endOn(child, id, 'acts');
      const aimed = casting.targets.map((target) => target.id);
      const left = switches
        ? bearers.filter((one) => !aimed.includes(one))
        : from;
      for (const old of left) {
        combat.change(child, old, (value) => endEffect(value, spell, id));
      }
      if (last) endConcentration(combat, child, id);
      return { ...casting, outcomes };
    });
  }

  /** Those who have the effect of a spell of a creature. */
  bearersOf(state: Readonly<C>, caster: string, spell: string) {
    return Object.keys(state.combatants).filter((id) =>
      findCombatant(state, id).effects.some(
        (one) => one.id === spell && one.source === caster,
      ),
    );
  }

  /**
   * Takes an action to end the effect of a spell, on oneself or on someone
   * within 5 feet, as its `undone` says. Gives the check, `null` if it needs
   * none.
   */
  undo(
    ctx: Context<C>,
    id: string,
    spell: string,
    {
      target = id,
      situation,
    }: { target?: string; situation?: Omit<Situation, 'difficulty'> } = {},
  ): Promise<Result<CombatTest | null>> {
    const { combat } = this;
    return combat.action(ctx, `Undo: ${spell}`, async (child) => {
      const { undone } = findSpell(this.spells, spell);
      if (!undone || (undone.by === 'bearer' && target !== id)) {
        throw new Error(`"${spell}" is not undone that way`);
      }
      const { effects } = findCombatant(child.value, target);
      const effect = effects.find((one) => one.id === spell);
      const { skill, save, option } = undone;
      if (
        !effect ||
        effect.data['resisted'] === true ||
        (option !== undefined && effect.data['option'] !== option)
      ) {
        return child.refuse({
          code: 'combat.no-effect',
          detail: { id: target },
        });
      }
      checkRange(child, combat.distance(child.value, id, target) ?? 0, TOUCH);
      const { cost = 'action' } = undone;
      if (cost !== null) valueOf(child, await combat.spend(child, id, cost));
      let test: CombatTest | null = null;
      const difficulty =
        undone.difficulty ?? (effect.data['difficulty'] as number);
      if (save) {
        const request = { ability: save, difficulty, situation };
        test = valueOf(child, await combat.save(child, target, request));
      } else if (skill) {
        const actor = findCombatant(child.value, id);
        const check = skillCheck(actor.creature, skill, {
          ...situation,
          difficulty,
        });
        test = valueOf(
          child,
          await combat.test(child, combatTest(actor, check)),
        );
      }
      if (test === null || test.result?.success) {
        combat.change(child, target, (value) =>
          endEffect(value, spell, effect.source),
        );
      }
      return test;
    });
  }

  /** Ends a spell that lasts, as its caster may unless it is incapacitated. */
  dismiss(ctx: Context<C>, id: string, spell: string): Promise<Result<void>> {
    const { combat } = this;
    return combat.action(ctx, `Dismiss: ${spell}`, async (child) => {
      const caster = findCombatant(child.value, id);
      if (caster.dead || isIncapacitated(caster)) {
        child.refuse({ code: 'combat.incapacitated', detail: { id } });
      }
      if (concentrationOf(caster)?.data['on'] === spell) {
        endConcentration(combat, child, id);
      }
      this.renounce(child, id, spell);
    });
  }

  /** Reads the sheet of the caster: with what, at which level. */
  private prepare(
    ctx: Context<C>,
    id: string,
    spellId: string,
    request: CastRequest,
  ): { plan: CastingPlan; source: Spellcasting } {
    const spell = findSpell(this.spells, spellId);
    const { ritual = false, free = false } = request;
    if (ritual && !spell.ritual) throw new Error(`"${spellId}" is no ritual`);
    const caster = findCombatant(ctx.value, id);
    const source = (caster.creature.spellcasting ?? []).find(
      (one) =>
        (request.source === undefined || one.id === request.source) &&
        knows(one, spell, spellId, { ritual, free }),
    );
    if (!source) {
      return ctx.refuse({
        code: 'combat.not-prepared',
        detail: { spell: spellId },
      });
    }

    let way: Casting['way'] = 'slot';
    let resource: string | null = null;
    let { level } = spell;
    if (ritual) way = 'ritual';
    else if (free) {
      way = 'free';
      resource = source.free?.[spellId] as string;
    } else if (level === 0) way = 'cantrip';
    else {
      const slot = spellSlotsOf(caster.resources).find((one) =>
        request.slot === undefined
          ? one.left > 0 && one.level >= level
          : one.resource === request.slot,
      );
      if (!slot || slot.left === 0 || slot.level < level) {
        return ctx.refuse({
          code: 'combat.no-slot',
          detail: { spell: spellId, level },
        });
      }
      ({ level, resource } = slot);
    }
    const { weapon } = request;
    const { weapons } = spell;
    if (weapons && weapon === undefined) {
      throw new Error(`"${spellId}" needs a weapon`);
    }
    if (weapons && weapons !== 'any') {
      const held = weapon as string;
      if (!weapons.includes(held) || !caster.wielded.includes(held)) {
        ctx.refuse({ code: 'combat.not-wielded', detail: { weapon: held } });
      }
    }
    const asked = { ...request, level, way, resource };
    return {
      plan: this.planOn(ctx.value, id, spell, source, asked),
      source,
    };
  }

  /** A casting, with what it takes from the sheet of its caster. */
  private planOn(
    state: Readonly<C>,
    id: string,
    spell: Spell,
    { id: source, ability }: Spellcasting,
    {
      option: asked,
      weapon,
      ...how
    }: Pick<CastingPlan, 'level' | 'way' | 'resource'> &
      Pick<CastRequest, 'option' | 'weapon'>,
  ): CastingPlan {
    const { level, way, resource } = how;
    const option = chosenOption(spell, asked);
    const { creature } = findCombatant(state, id);
    return {
      spell: spell.id,
      caster: id,
      source,
      ...{ level, way, resource, ability },
      difficulty: spellDifficulty(creature, ability),
      ...(option !== undefined && { option }),
      ...(weapon !== undefined && { weapon }),
    };
  }

  /** How many times a spell grows. */
  private growth(
    spell: Spell,
    level: number,
    creature: Creature,
    source: Spellcasting,
  ): number {
    return spell.level === 0
      ? cantripGrowth(creature, source)
      : level - spell.level;
  }

  /** What the caster casts it with, on its sheet. */
  private sourceOf(
    state: Readonly<C>,
    { caster, source }: Pick<CastingPlan, 'caster' | 'source'>,
  ): Spellcasting {
    const { spellcasting } = findCombatant(state, caster).creature;
    return spellcasting?.find((one) => one.id === source) as Spellcasting;
  }

  /** A casting with its targets, which it can reach. */
  private target(
    ctx: Context<C>,
    plan: CastingPlan,
    source: Spellcasting,
    request: ReleaseRequest,
    spell: Spell = this.shape(ctx.value, plan),
  ): Casting {
    const { aimedAt, distance = 0, near, favored } = request;
    const max = reachOf(spell);
    if (aimedAt !== undefined) {
      const { dispels, breaks } = spell;
      if (!dispels && !breaks) {
        throw new Error(`"${plan.spell}" ends no spell`);
      }
      const aimed = this.map?.spellOf(ctx.value, aimedAt);
      if (!aimed || !(dispels || breaks?.includes(aimed.spell))) {
        ctx.refuse({ code: 'combat.no-effect', detail: { id: aimedAt } });
      }
      checkRange(ctx, distance, max);
      return { ...plan, aimedAt, targets: [], outcomes: [] };
    }
    const targets = this.aim(ctx, plan, source, request, spell);
    const caster = findCombatant(ctx.value, plan.caster);
    if (spell.area || spell.targets?.object) checkRange(ctx, distance, max);
    targets.forEach((target, index) => {
      // It leaps to the next ones from the first one.
      const within = spell.targets?.within;
      const isNext =
        (spell.chain ?? within) !== undefined && index > 0 && !spell.area;
      const aimed =
        isNext && within !== undefined
          ? { ...spell, targets: { ...spell.targets, seen: false } }
          : spell;
      this.checkTarget(ctx, aimed, caster, target);
      if (isNext && within !== undefined) {
        const [first] = targets;
        const leap = this.combat.distance(ctx.value, first.id, target.id);
        checkRange(ctx, leap ?? 0, within);
      }
      if (!spell.area && !isNext) {
        checkRange(ctx, target.distance as number, max);
      }
    });
    if (spell.trigger?.on === 'strike') this.checkHit(ctx, plan, targets);
    if (favored?.length && !spell.favors) {
      throw new Error(`"${plan.spell}" favors nobody`);
    }
    return {
      ...plan,
      targets,
      outcomes: [],
      ...(favored && { favored: [...favored] }),
      ...(near && { near: [...near] }),
    };
  }

  /** Refuses what only follows a hit, unless this is that hit. */
  private checkHit(
    ctx: Context<C>,
    { caster: id }: CastingPlan,
    [target]: readonly SpellTarget[],
  ): void {
    const { attack, test } = ctx.value.pending;
    const { attacker, target: hit } = attack?.request ?? {};
    if (attacker !== id || hit !== target.id || !test?.result?.success) {
      ctx.refuse({ code: 'combat.no-follow-up', detail: { id } });
    }
  }

  /** The targets, one for each dart or ray, with their distances. */
  private aim(
    ctx: Context<C>,
    { caster: id, level, spell: name }: CastingPlan,
    source: Spellcasting,
    request: ReleaseRequest,
    spell: Spell,
  ): SpellTarget[] {
    const self = reachOf(spell) === 0 && !spell.area;
    // With a higher slot, it may reach others: still the caster by default.
    const base = this.spells[name];
    const isOwn = base.range === 'self' && !base.targets && !base.options;
    const given =
      request.targets ?? (self || (isOwn && !spell.area) ? [id] : []);
    const asked = given.map((target) => ({
      ...(typeof target === 'string' ? { id: target } : target),
    }));
    for (const target of asked) {
      target.distance ??=
        this.combat.distance(ctx.value, id, target.id) ?? TOUCH;
    }
    const { creature } = findCombatant(ctx.value, id);
    const { area, chain, targets = {} } = spell;
    const { count = 1, more = 0, repeat = false, object } = targets;
    const max = area
      ? (area.chosen ?? Infinity)
      : chain !== undefined
        ? 1 + level
        : count + more * this.growth(spell, level, creature, source);
    if (asked.length > max) {
      return ctx.refuse({
        code: 'combat.too-many-targets',
        detail: { count: asked.length, max },
      });
    }
    if (area || (object && asked.length === 0)) return asked;
    if (asked.length === 0) throw new Error('A spell needs a target');
    if (self && asked.some((target) => target.id !== id)) {
      throw new Error('This spell is only for its caster');
    }
    if (repeat) {
      return Array.from({ length: max }, (_, index) => ({
        ...asked[index % asked.length],
      }));
    }
    if (new Set(asked.map((target) => target.id)).size < asked.length) {
      throw new Error('The same target twice');
    }
    return asked;
  }

  private checkComponents(
    ctx: Context<C>,
    { caster: id, source, spell }: CastingPlan,
    { materials = false }: Pick<CastRequest, 'materials'>,
  ): void {
    const { components } = this.spells[spell];
    const caster = findCombatant(ctx.value, id);
    const { gear, effects, wielded, creature } = caster;
    const denied = deniedBy(caster, 'cast');
    if (denied !== null) {
      ctx.refuse({ code: 'combat.prevented', detail: { by: denied } });
    }
    const lacks = (component: 'verbal' | 'somatic' | 'material') =>
      ctx.refuse({ code: 'combat.no-component', detail: { component } });
    const { armor, shield, training } = gear;
    if (armor && !training.armor.includes(armor.category)) {
      ctx.refuse({ code: 'combat.armored', detail: { armor: armor.id } });
    }
    const { verbal, somatic, material } = components;
    if (verbal && modifiersOf(effects, 'mute').some(Boolean)) lacks('verbal');

    let needsHand = somatic === true;
    if (material) {
      const focus = creature.spellcasting?.find(
        (one) => one.id === source,
      )?.focus;
      const replaceable = !material.cost && !material.consumed;
      if (!materials && !(replaceable && focus !== undefined)) {
        lacks('material');
      }
      if (materials) needsHand = true;
      // The hand that holds the focus makes the gestures too.
      else if (wielded.includes(focus as string) || shield?.id === focus) {
        needsHand = false;
      } else if (focus !== 'worn') needsHand = true;
    }
    if (needsHand && handsLeft(ctx.value, id) < 1) {
      lacks(somatic ? 'somatic' : 'material');
    }
  }

  private checkTarget(
    ctx: Context<C>,
    { attack, save, damage, facing, ...spell }: Spell,
    caster: Combatant,
    { id, distance = 0, cover, unseen }: SpellTarget,
  ): void {
    const { targets, area, weapon, revives } = spell;
    const target = findCombatant(ctx.value, id);
    if (caster !== target && isApart(caster, target)) {
      ctx.refuse({ code: 'combat.away', detail: { id } });
    }
    if (target.dead) {
      if (revives !== undefined) return;
      // An explosion does not choose.
      if (!area) ctx.refuse({ code: 'combat.dead', detail: { id } });
      return;
    }
    if (cover === 'total') {
      ctx.refuse({ code: 'combat.covered', detail: { target: id } });
    }
    const harms = attack || save || damage || weapon || facing;
    const isCharmed = conditionsOf(caster).some(
      ({ condition, source }) => condition === 'charmed' && source === id,
    );
    if (harms && isCharmed && !area) {
      ctx.refuse({ code: 'combat.charmed', detail: { by: id } });
    }
    if (
      targets?.seen &&
      id !== caster.creature.id &&
      (unseen?.includes('target') ||
        !canSee(statusOf(caster), target, distance))
    ) {
      ctx.refuse({ code: 'combat.unseen', detail: { id } });
    }
  }

  private registerSteps(): void {
    const { combat, pipeline } = this;
    const source = MAGIC_RULES;
    const read = (ctx: Context<C>) => {
      const casting = ctx.value.pending.casting as Casting;
      return { casting, spell: this.shape(ctx.value, casting) };
    };

    pipeline.use({
      label: 'Check the spell',
      source,
      order: castOrder.check,
      middleware: async (ctx) => {
        checkSlot(ctx, read(ctx).casting);
        await ctx.next();
      },
    });

    pipeline.use({
      label: 'Take the time',
      source,
      order: castOrder.act,
      middleware: async (ctx) => {
        const { casting, spell } = read(ctx);
        const { caster: id, way } = casting;
        const { time = 'action' } = spell;
        const isReadied = casting.readied !== undefined;
        const rounds =
          leftOf(ctx.value, id, casting.spell) ?? roundsOf(spell, way);
        valueOf(
          ctx,
          isReadied
            ? await combat.spend(ctx, id, 'action')
            : isLong(time) || time === 'action'
              ? await combat.magic(ctx, id)
              : await combat.spend(ctx, id, time),
        );
        // A long casting asks for concentration too, and so does holding one.
        if (spell.concentration || rounds > 0 || isReadied) {
          endConcentration(combat, ctx, id);
        }
        // In a fight, the turns have gone by.
        if (rounds > 0 && isOutside(ctx.value)) {
          passTime(combat, ctx, id, { amount: rounds, unit: 'round' });
        }
        await ctx.next();
      },
    });

    pipeline.use({
      label: 'Let the others react',
      source,
      order: castOrder.react,
      middleware: async (ctx) => {
        const { casting, spell } = read(ctx);
        const { verbal, somatic, material } = spell.components;
        const by =
          verbal || somatic || material
            ? await this.interrupt(ctx, casting)
            : null;
        if (by === null) return ctx.next();
        ctx.update((draft) => {
          const { pending } = draft as CombatState;
          (pending.casting as Casting).counteredBy = by;
        });
        const { caster: id, way, resource } = casting;
        // Only a slot is spared.
        if (way === 'free' && resource !== null) {
          valueOf(ctx, await combat.use(ctx, id, resource));
        }
        this.reveal(ctx, casting, spell);
      },
    });

    pipeline.use({
      label: 'Expend the slot',
      source,
      order: castOrder.expend,
      middleware: async (ctx) => {
        const { casting, spell } = read(ctx);
        const { caster: id, way, resource, readied } = casting;
        if (resource !== null && !this.isSpared(ctx.value, casting)) {
          valueOf(ctx, await combat.use(ctx, id, resource));
        }
        if (way === 'slot') this.markSlot(ctx, id);
        // The attack of a spell still has what its casting ends.
        if (!(spell.attack || spell.weapon) || readied !== undefined) {
          this.reveal(ctx, casting, spell);
        }
        await ctx.next();
      },
    });

    pipeline.use({
      label: 'Resolve the spell',
      source,
      order: castOrder.resolve,
      middleware: async (ctx) => {
        const { casting, spell } = read(ctx);
        if (this.isFumbled(ctx.value, casting, spell)) {
          ctx.update((draft) => {
            const { pending } = draft as CombatState;
            (pending.casting as Casting).fumbled = true;
          });
          return ctx.next();
        }
        if (casting.readied !== undefined) {
          this.hold(ctx, casting);
          return ctx.next();
        }
        const outcomes = await this.resolve(ctx, casting, spell);
        ctx.update((draft) => {
          const { pending } = draft as CombatState;
          (pending.casting as Casting).outcomes = outcomes;
        });
        if (spell.attack || spell.weapon) this.reveal(ctx, casting, spell);
        valueOf(ctx, await combat.happen(ctx, casting.caster, 'cast'));
        await ctx.next();
      },
    });
  }

  /** Whether a slot comes back at once: see `recallsSlots`. */
  private isSpared(
    state: Readonly<C>,
    { caster, way, level }: CastingPlan,
  ): boolean {
    const { effects } = findCombatant(state, caster);
    const highest = Math.max(0, ...modifiersOf(effects, 'recallsSlots'));
    return (
      way === 'slot' &&
      level <= highest &&
      rollDice('1d4', this.combat.roller).total === level
    );
  }

  /** Whether slowed gestures make a spell fail. */
  private isFumbled(
    state: Readonly<C>,
    { caster }: CastingPlan,
    { components }: Spell,
  ): boolean {
    const { effects } = findCombatant(state, caster);
    const chances = Math.max(0, ...modifiersOf(effects, 'fumbles'));
    return (
      components.somatic === true &&
      chances > 0 &&
      rollDice('1d100', this.combat.roller).total <= chances
    );
  }

  /** The spells that follow a hit, or that catch who falls. */
  private registerStrikes(): void {
    const { combat } = this;
    const source = MAGIC_RULES;

    combat.pipelines.attacked.use({
      label: 'Spells that follow a hit',
      source,
      order: after(attackedOrder.react),
      middleware: async (ctx) => {
        await this.offerStrike(ctx);
        await ctx.next();
      },
    });

    combat.pipelines.fall.use({
      label: 'Spells against a fall',
      source,
      order: fallOrder.react,
      middleware: async (ctx) => {
        const { id } = ctx.value.pending.fall as Fall;
        for (const who of Object.keys(ctx.value.combatants)) {
          if (await this.offer(ctx, who, 'fall', id)) break;
        }
        await ctx.next();
      },
    });

    combat.pipelines.damage.use({
      label: 'Dice that burst',
      source,
      order: after(damageOrder.roll),
      middleware: async (ctx) => {
        const { spell, parts } = ctx.value;
        const added = spell?.bursts
          ? burst(parts[0], spell.bursts, combat.roller)
          : [];
        if (added.length > 0) {
          ctx.update((draft) => {
            draft.parts[0].rolls.push(...added);
          });
        }
        await ctx.next();
      },
    });
  }

  /** Offers who has just hit with a weapon to cast a spell on top of it. */
  private async offerStrike(ctx: Context<C>): Promise<void> {
    const { attack, test } = ctx.value.pending;
    // That of a spell has no weapon.
    if (!attack || !test?.weapon || !test.result?.success) return;
    const { attacker: id, target } = attack.request;
    const { decide } = this.combat;
    const isMelee = !test.weapon.ranged;
    for (const spell of this.reactionsOf(ctx.value, id, 'strike')) {
      if (this.spells[spell].trigger?.melee && !isMelee) continue;
      const { budget } = findCombatant(ctx.value, id);
      const { current } = ctx.value.turn;
      const isFree = budget.bonusAction && current === id;
      if (!isFree && !isOutside(ctx.value)) return;
      const ways = await this.waysTo(ctx, id, spell, [{ id: target }]);
      if (ways.size === 0) continue;
      const question = {
        creature: id,
        source: spell,
        options: [...ways.keys()],
        min: 1,
        max: 1,
      };
      const chosen = await ask(decide, 'choice', question, ctx.signal);
      if (!chosen) continue;
      await this.cast(ctx, id, spell, ways.get(chosen[0]));
    }
  }

  /** The ways a creature could cast a spell now, by what each one uses. */
  private async waysTo(
    ctx: Context<C>,
    id: string,
    spell: string,
    targets: SpellTarget[],
  ): Promise<Map<string, CastRequest>> {
    const ways = new Map<string, CastRequest>();
    for (const [name, way] of waysOf(findCombatant(ctx.value, id), spell)) {
      const request = { ...way, targets };
      if (!ways.has(name) && (await this.isPossible(ctx, id, spell, request)))
        ways.set(name, request);
    }
    return ways;
  }

  /** The spells that a creature may cast when something happens to it. */
  private registerReactions(): void {
    const { attacked, hurt } = this.combat.pipelines;
    const source = MAGIC_RULES;

    attacked.use({
      label: 'Spells against a hit',
      source,
      order: attackedOrder.react,
      middleware: async (ctx) => {
        const { target, creature, result } = ctx.value.pending
          .test as CombatTest;
        if (target && result?.success) {
          const armorClass = () =>
            currentArmorClass(findCombatant(ctx.value, target.id));
          const before = armorClass();
          await this.offer(ctx, target.id, 'hit', creature);
          const gained = armorClass() - before;
          if (gained !== 0) {
            ctx.update((draft) => {
              const test = (draft as CombatState).pending.test as CombatTest;
              test.difficulty = (test.difficulty as number) + gained;
              test.result = resolveD20(test);
            });
          }
        }
        await ctx.next();
      },
    });

    hurt.use({
      label: 'Spells against who hurts',
      source,
      order: after(hurtOrder.react),
      middleware: async (ctx) => {
        const { target, attacker } = ctx.value.pending.damage as Damage;
        const { combatants } = ctx.value;
        if (
          attacker !== null &&
          attacker !== target &&
          Object.hasOwn(combatants, attacker)
        ) {
          await this.offer(ctx, target, 'hurt', attacker);
        }
        await ctx.next();
      },
    });
  }

  /** Offers the others to counter a casting; the id of who did. */
  private async interrupt(
    ctx: Context<C>,
    { caster, way }: Casting,
  ): Promise<string | null> {
    const others = ctx.value.turn.order
      .map(({ id }) => id)
      .filter(
        (id) =>
          id !== caster && this.reactionsOf(ctx.value, id, 'casting').length,
      );
    if (others.length === 0) return null;
    // Its slot is set aside: it has no other one to counter in return.
    if (way === 'slot') this.markSlot(ctx, caster);
    let by: string | null = null;
    for (const id of others) {
      const cast = await this.offer(ctx, id, 'casting', caster);
      if (
        cast &&
        this.spells[cast.spell].counters &&
        cast.outcomes.some(({ affected }) => affected)
      ) {
        by = id;
        break;
      }
    }
    if (way === 'slot') {
      this.combat.change(ctx, caster, (value) => endEffect(value, SLOT_USED));
    }
    return by;
  }

  /** The spells of a creature that something allows. */
  private reactionsOf(
    state: Readonly<C>,
    id: string,
    on: Trigger['on'],
    named?: string,
  ): string[] {
    const { spellcasting = [] } = findCombatant(state, id).creature;
    const known = spellcasting.flatMap(({ cantrips, prepared, free = {} }) => [
      ...cantrips,
      ...prepared,
      ...Object.keys(free),
    ]);
    return [...new Set(known)].filter((spell) => {
      // The sheet may have some that the game does not.
      const trigger = Object.hasOwn(this.spells, spell)
        ? this.spells[spell].trigger
        : undefined;
      return (
        trigger?.on === on &&
        (named === undefined || trigger.spells?.includes(named) === true)
      );
    });
  }

  /**
   * Offers a creature to cast one of its spells with its reaction, because of
   * another one. Only what it can cast is offered; with several slots, or a
   * free use, it chooses. Gives the casting, if there is one.
   */
  private async offer(
    ctx: Context<C>,
    id: string,
    on: Trigger['on'],
    because: string,
    named?: string,
  ): Promise<Casting | null> {
    const { decide } = this.combat;
    if (!statusOf(findCombatant(ctx.value, id)).reaction) return null;
    for (const spell of this.reactionsOf(ctx.value, id, on, named)) {
      const isSelf = this.spells[spell].range === 'self';
      const targets = [this.lineTo(ctx.value, id, isSelf ? id : because)];
      const ways = await this.waysTo(ctx, id, spell, targets);
      const [first] = ways.keys();
      if (first === undefined) continue;

      const question = { creature: id, source: spell, target: because };
      if (!(await ask(decide, 'reaction', question, ctx.signal))) continue;
      const chosen =
        ways.size > 1
          ? await ask(
              decide,
              'choice',
              {
                creature: id,
                source: spell,
                options: [...ways.keys()],
                min: 1,
                max: 1,
              },
              ctx.signal,
            )
          : null;
      const run = await this.cast(
        ctx,
        id,
        spell,
        ways.get(chosen?.[0] ?? first),
      );
      return run.status === 'success' ? run.value : null;
    }
    return null;
  }

  /** Whether a spell could be cast now; changes nothing. */
  private async isPossible(
    ctx: Context<C>,
    id: string,
    spell: string,
    request: CastRequest,
  ): Promise<boolean> {
    const run = await this.combat.action(ctx, 'Try a spell', async (child) => {
      const { plan, source } = this.prepare(child, id, spell, request);
      checkSlot(child, plan);
      this.target(child, plan, source, request);
      this.checkComponents(child, plan, request);
    });
    return run.status === 'success';
  }

  /** What is known of the line from a creature to who it reacts to. */
  private lineTo(state: Readonly<C>, id: string, to: string): SpellTarget {
    if (id === to) return { id, distance: 0 };
    const line = this.map?.line(state, id, to);
    if (line) return { id: to, ...line };
    const { test, attack, casting } = state.pending;
    // Without a map, what the game said of the attack or of the spell.
    const said = [
      test?.creature === to && test.target?.id === id
        ? test.target.distance
        : undefined,
      attack?.request.attacker === to && attack.request.target === id
        ? attack.request.distance
        : undefined,
      casting?.caster === to
        ? casting.targets.find((target) => target.id === id)?.distance
        : undefined,
    ].find((distance) => distance !== undefined);
    return { id: to, ...(said !== undefined && { distance: said }) };
  }

  /** Until the end of the turn, whoever plays it, no other slot is used. */
  private markSlot(ctx: Context<C>, id: string): void {
    const { current, round } = ctx.value.turn;
    if (current === null) return;
    this.combat.apply(ctx, id, {
      id: SLOT_USED,
      until: { id: current, round, phase: 'end' },
    });
  }

  /** Keeps a readied spell, as long as its caster concentrates on it. */
  private hold(ctx: Context<C>, casting: Casting): void {
    const { caster: id, spell: on, readied = '' } = casting;
    const data = { ...planOf(casting), readied };
    const until = untilNextTurn(ctx.value, id);
    concentrate(this.combat, ctx, id, {
      on,
      until,
      data,
    });
  }

  /** Ends what casting a spell ends on the caster. */
  private reveal(
    ctx: Context<C>,
    { caster }: Casting,
    { components }: Spell,
  ): void {
    if (components.verbal) this.combat.endOn(ctx, caster, 'speaks');
    this.combat.endOn(ctx, caster, 'casts');
  }

  /** Ends a spell of a creature, wherever it is. */
  private renounce(ctx: Context<C>, id: string, spell: string): void {
    for (const other of Object.keys(ctx.value.combatants)) {
      this.combat.change(ctx, other, (value) => endEffect(value, spell, id));
    }
    for (const key of this.map?.areasOf(ctx.value, id, spell) ?? []) {
      this.map?.end(ctx, key);
    }
  }

  /** What the spell does to each target. */
  private async resolve(
    ctx: Context<C>,
    casting: Casting,
    spell: Spell,
  ): Promise<SpellOutcome[]> {
    const { caster: id, spell: on } = casting;
    const { lasting } = spell;
    if (spell.once) this.renounce(ctx, id, on);
    if (spell.concentration) {
      const until = untilOf(ctx.value, id, spell);
      const onCreatures =
        spell.effect !== undefined && !lasting && !spell.endures;
      // For what it does again.
      const data = spell.again && {
        ...planOf(casting),
        targets: casting.targets.map((target) => target.id),
      };
      concentrate(this.combat, ctx, id, { on, until, onCreatures, data });
    }
    if (spell.onCaster) {
      const { save, ...own } = spell;
      const work = { casting, spell: own, mark: markOf(casting) };
      const trace = this.traceOf(ctx.value, casting, spell);
      await this.leave(ctx, work, id, spell.onCaster, trace);
    }
    const { aimedAt } = casting;
    if (aimedAt !== undefined && spell.breaks) {
      this.map?.end(ctx, aimedAt);
      return [{ ...nothing(aimedAt), affected: true }];
    }
    if (aimedAt !== undefined) {
      return [await this.dispel(ctx, casting, aimedAt, [aimedAt])];
    }
    // Some count as a hit without any roll.
    for (const target of new Set(casting.targets.map((one) => one.id))) {
      if (target !== id) await this.offer(ctx, target, 'hit', id, on);
    }
    // It may wait for someone to come in.
    if (lasting?.on && !lasting.on.includes('appear')) {
      return casting.targets.map((target) => nothing(target.id));
    }
    return this.reach(ctx, casting, spell);
  }

  /** The same, without what only its casting does. */
  private async reach(
    ctx: Context<C>,
    casting: Casting,
    spell: Spell,
    { until }: { until?: Until | null } = {},
  ): Promise<SpellOutcome[]> {
    const { caster: id, level } = casting;
    if (spell.facing) return this.face(ctx, casting, spell);
    if (spell.favors) return this.favor(ctx, casting, spell);
    const trace = this.traceOf(ctx.value, casting, spell);
    const { times, modifier } = trace;

    const reached: SpellTarget[] = [];
    const lost = new Set<string>();
    for (const target of casting.targets) {
      if (!isOpen(spell, findCombatant(ctx.value, target.id), casting)) {
        continue;
      }
      if (this.map?.shields(ctx.value, id, target.id, level)) continue;
      const isAimed =
        (spell.damage || spell.kills) && !spell.area && !spell.attack;
      if (
        lost.has(target.id) ||
        (isAimed && (await this.combat.isWarded(ctx, id, target.id)))
      ) {
        lost.add(target.id);
      } else reached.push(target);
    }
    const parts = (spell.damage ?? [])
      .map(({ type, types, bursts, ability, ...dice }) => ({
        dice: plus(grown(dice, times), ability ? modifier : 0),
        type,
        types,
        bursts: bursts ? Math.max(0, modifier) : 0,
      }))
      .filter(({ dice }) => dice.count > 0 || dice.modifier !== 0);
    const mark = markOf(casting);
    const work = { casting, spell, parts, mark, reached };

    let outcomes: SpellOutcome[];
    if (spell.weapon) outcomes = await this.swing(ctx, work);
    else if (spell.attack) outcomes = await this.strike(ctx, work);
    else if (spell.save) outcomes = await this.force(ctx, work);
    else outcomes = await this.bestow(ctx, work, times);

    const affected = new Set(
      outcomes.flatMap((one) => (one.affected ? [one.id] : [])),
    );
    if ([...affected].some((target) => target !== id)) {
      this.combat.endOn(ctx, id, 'affects');
    }
    for (const { id: target, affected: isHurt, damage } of outcomes) {
      if (isHurt && spell.kills) this.combat.kill(ctx, target);
      if (!isHurt || !damage) continue;
      const { withers, slays } = spell;
      const { total: taken } = damage.result as DamageResult;
      this.combat.change(ctx, target, (value) => {
        if (slays && value.hitPoints.current === 0 && !value.dead) {
          return slay(value);
        }
        return withers ? wither(value, taken) : value;
      });
    }
    await this.overwhelm(ctx, work, affected, modifier);
    for (const target of affected) {
      if (!spell.effect) break;
      await this.leave(ctx, work, target, spell.effect, trace, until);
    }
    for (const { id: target, test } of outcomes) {
      if (!spell.resisted || affected.has(target) || !test) continue;
      const { lasts = { turn: 'start' as const } } = spell.resisted;
      const data = { ...spell.resisted.data, resisted: true };
      const effect = { ...spell.resisted, lasts, data };
      await this.leave(ctx, work, target, effect, trace);
    }
    // Everyone resisted.
    if (spell.concentration && spell.effect && holdsNothing(ctx.value, id)) {
      endConcentration(this.combat, ctx, id);
    }
    this.map?.dispel(ctx);
    // Then those it does nothing to.
    const missed = casting.targets
      .filter((target) => !reached.includes(target))
      .map((target) => nothing(target.id));
    const next = spell.then
      ? await this.goThrough(ctx, casting, spell, affected)
      : [];
    return [...outcomes, ...missed, ...next];
  }

  /** What a spell does to each target, by what it is or by a roll. */
  private async face(
    ctx: Context<C>,
    casting: Casting,
    { facing, ...spell }: Spell,
  ): Promise<SpellOutcome[]> {
    const outcomes: SpellOutcome[] = [];
    for (const target of casting.targets) {
      const combatant = findCombatant(ctx.value, target.id);
      const deeds = isOpen(spell, combatant, casting)
        ? facing?.(combatant, casting, this.combat.roller)
        : null;
      const own = { ...casting, targets: [target] };
      outcomes.push(
        ...(deeds
          ? await this.reach(ctx, own, { ...spell, ...deeds })
          : [nothing(target.id)]),
      );
    }
    return outcomes;
  }

  /** What a spell does to those that its caster favors, then to the others. */
  private async favor(
    ctx: Context<C>,
    casting: Casting,
    { favors, ...spell }: Spell,
  ): Promise<SpellOutcome[]> {
    const { favored = [], targets } = casting;
    const isFavored = ({ id }: SpellTarget) => favored.includes(id);
    const some = { ...casting, targets: targets.filter(isFavored) };
    const others = {
      ...casting,
      targets: targets.filter((one) => !isFavored(one)),
    };
    return [
      ...(await this.reach(ctx, some, { ...bare(spell), ...favors })),
      ...(await this.reach(ctx, others, spell)),
    ];
  }

  /** What an effect keeps of its casting, for what reads it later. */
  private traceOf(
    state: Readonly<C>,
    casting: Casting,
    spell: Spell,
  ): CastingPlan & { modifier: number; times: number } {
    const { creature } = findCombatant(state, casting.caster);
    const source = this.sourceOf(state, casting);
    return {
      ...planOf(casting),
      modifier: abilityModifier(creature.abilities[casting.ability]),
      times: this.growth(spell, casting.level, creature, source),
    };
  }

  /** The second part of a spell. */
  private goThrough(
    ctx: Context<C>,
    casting: Casting,
    spell: Spell,
    affected: ReadonlySet<string>,
  ): Promise<SpellOutcome[]> {
    const { around, ...deeds } = spell.then as NonNullable<Spell['then']>;
    const [first] = casting.targets;
    const targets: SpellTarget[] =
      around === undefined
        ? [...affected].map((target) => ({ id: target }))
        : (this.map?.near(ctx.value, first.id, around) ??
          [first.id, ...(casting.near ?? [])].map((target) => ({
            id: target,
          })));
    return this.reach(
      ctx,
      { ...casting, targets },
      {
        ...bare(spell),
        ...{ range: 'self', area: undefined, immune: undefined },
        // Nobody chooses who is in the burst.
        ...(around !== undefined && {
          area: { shape: 'sphere', size: around },
        }),
        ...deeds,
      },
    );
  }

  /** What a spell does at once to those it affects, besides the damage. */
  private async overwhelm(
    ctx: Context<C>,
    { spell, casting }: Work,
    affected: ReadonlySet<string>,
    modifier: number,
  ): Promise<void> {
    const { combat } = this;
    const { prone, push, disarms, distracts, hurries, raises } = spell;
    for (const target of affected) {
      if (findCombatant(ctx.value, target).dead) continue;
      if (push !== undefined) {
        const feet =
          typeof push === 'number'
            ? push
            : push.feet + push.ability * Math.max(0, modifier);
        await combat.push(ctx, target, casting.caster, feet);
      }
      if (prone) await combat.knockProne(ctx, target);
      if (
        raises &&
        hasCondition(findCombatant(ctx.value, target), 'prone') &&
        (await combat.react(ctx, target, spell.id))
      ) {
        combat.change(ctx, target, (value) => removeCondition(value, 'prone'));
      }
      if (disarms) {
        combat.change(ctx, target, (value) => ({ ...value, wielded: [] }));
      }
      if (distracts) endConcentration(combat, ctx, target);
      if (hurries) {
        combat.change(ctx, target, ({ budget, ...value }) => ({
          ...value,
          budget: { ...budget, dashes: budget.dashes + 1 },
        }));
      }
    }
  }

  /** Puts the effect of a spell on a creature. */
  private async leave(
    ctx: Context<C>,
    { casting, spell, mark }: Pick<Work, 'casting' | 'spell' | 'mark'>,
    target: string,
    { lasts, as, ...effect }: SpellEffect,
    trace: CastingPlan & { modifier: number; times: number },
    until?: Until | null,
  ): Promise<void> {
    const { combat } = this;
    const { caster: id, difficulty } = casting;
    // Lost meanwhile, even by who paralyzes itself, it holds nothing any more.
    if (
      findCombatant(ctx.value, target).dead ||
      (spell.concentration &&
        concentrationOf(findCombatant(ctx.value, id))?.data['on'] !== mark.id)
    ) {
      return;
    }
    const { ability, repeat } = spell.save ?? {};
    const { definition, definitions, again, undone } = spell;
    const { data } = effect;
    const { bolsters } = spell;
    const maximum =
      bolsters && rollDice(grown(bolsters, trace.times), combat.roller).total;
    // Its next turn, for what starts then, is not the one being played.
    const { current, round } = ctx.value.turn;
    const since = current === null ? null : `${current}:${round}`;
    const input = {
      ...effect,
      ...(maximum && { modifiers: { ...effect.modifiers, maximum } }),
      id: as ?? mark.id,
      source: id,
      until:
        until !== undefined && !lasts
          ? until
          : untilOf(ctx.value, id, lasts ? { duration: lasts } : spell, target),
      level: mark.level,
      // For what reads it later.
      data:
        definition || definitions || again || undone
          ? { ...trace, since, ...data }
          : data,
      ...(ability &&
        repeat && { save: { ability, difficulty, phase: repeat } }),
      ...(spell.concentration && { heldBy: id }),
    };
    const run = await combat.resize(ctx, target, input);
    // Without the room for its new size, it keeps its own.
    if (run.status === 'failure') {
      const { grows, ...modifiers } = effect.modifiers as Modifiers;
      if (grows === undefined) ctx.refuse(run.reason);
      combat.apply(ctx, target, { ...input, modifiers });
    }
  }

  /** An attack with a weapon, that the spell guides. */
  private async swing(
    ctx: Context<C>,
    { casting, spell, parts, reached }: Work,
  ): Promise<SpellOutcome[]> {
    const { caster: attacker, ability } = casting;
    const weapon = casting.weapon as string;
    const type = spell.weapon?.type;
    const outcomes: SpellOutcome[] = [];
    for (const { id: target, distance = TOUCH, ...line } of reached) {
      const { cover, unseen, situation } = line;
      const request = {
        ...{ attacker, target, weapon, ability, situation },
        cost: null,
        added: parts.map((part) => ({ dice: part.dice, type: part.type })),
        ...(type && { damageType: type }),
      };
      const { test, damage } = valueOf(
        ctx,
        await (this.map?.attack(ctx, request) ??
          this.combat.attack(ctx, { ...request, distance, cover, unseen })),
      );
      const affected = test?.result?.success === true;
      outcomes.push({ ...nothing(target), affected, test, damage });
    }
    return outcomes;
  }

  /** An attack roll for each target or ray. */
  private async strike(
    ctx: Context<C>,
    { casting, spell, parts, mark, reached }: Work,
  ): Promise<SpellOutcome[]> {
    const { combat } = this;
    const { caster: id, ability } = casting;
    const kind = spell.attack as 'melee' | 'ranged';
    const { splash = false, chain, drains } = spell;
    const outcomes: SpellOutcome[] = [];
    let last: SpellOutcome | null = null;
    for (const { distance = TOUCH, ...target } of reached) {
      const victim = findCombatant(ctx.value, target.id);
      // Killed by the ray before.
      if (victim.dead) {
        outcomes.push(nothing(target.id));
        continue;
      }
      if (
        chain !== undefined &&
        last &&
        !this.leapsTo(ctx, last, target.id, chain)
      )
        break;
      const test = spellAttackTest(findCombatant(ctx.value, id), victim, {
        ...target,
        kind,
        ability,
        spell: mark,
        distance,
      });
      const made = valueOf(ctx, await combat.strike(ctx, test));
      combat.endOn(ctx, id, 'attacks');
      const affected = made.result?.success === true;
      const bursts = parts[0]?.bursts;
      const damage =
        (affected || splash) && parts.length > 0
          ? valueOf(
              ctx,
              await combat.damage(ctx, {
                target: target.id,
                attacker: id,
                critical: made.result?.critical,
                spell: { ...mark, hit: affected, ...(bursts && { bursts }) },
                halved: affected ? [] : ['miss'],
                parts,
              }),
            )
          : null;
      const taken = damage?.result?.total ?? 0;
      if (drains && taken > 1) {
        const bonuses = [{ label: mark.id, value: Math.floor(taken / 2) }];
        valueOf(ctx, await combat.heal(ctx, { target: id, bonuses }));
      }
      last = { ...nothing(target.id), affected, test: made, damage };
      outcomes.push(last);
    }
    return outcomes;
  }

  /** Whether an attack goes on to another target: two dice are the same. */
  private leapsTo(
    ctx: Context<C>,
    { id, damage }: SpellOutcome,
    to: string,
    within: number,
  ): boolean {
    const rolls = damage?.parts[0].rolls ?? [];
    const distance = this.combat.distance(ctx.value, id, to) ?? 0;
    return new Set(rolls).size < rolls.length && distance <= within;
  }

  /** A saving throw for each target, against one roll of the damage. */
  private async force(
    ctx: Context<C>,
    { casting, spell, parts, mark, reached }: Work,
  ): Promise<SpellOutcome[]> {
    // No dice for an area with nobody in it.
    if (reached.length === 0) return [];
    const { combat } = this;
    const {
      ability,
      half = false,
      ignoresCover,
      mode,
    } = spell.save as NonNullable<Spell['save']>;
    const save = {
      ability,
      difficulty: spell.save?.difficulty ?? casting.difficulty,
      against: [
        ...(spell.effect?.conditions ?? []),
        ...(spell.prone ? (['prone'] as const) : []),
      ],
      spell: mark,
    };
    const targets = reached.map(({ id, cover, situation, willing }) => {
      const shelter =
        cover && cover !== 'total' && ability === 'dexterity' && !ignoresCover
          ? [coverBonus(cover)]
          : [];
      const bonuses = [...(situation?.bonuses ?? []), ...shelter];
      // Nobody resists its own spell, unless it harms.
      const isWilling =
        willing ?? (id === casting.caster && !spell.area && !spell.damage);
      const found = mode?.(findCombatant(ctx.value, id));
      const isSettled = found === 'success' || found === 'failure';
      const changed = isSettled ? null : found;
      return {
        id,
        situation: {
          ...situation,
          bonuses,
          ...(changed && {
            [changed]: [...(situation?.[changed] ?? []), mark.id],
          }),
          ...(isSettled && { automatic: found }),
          ...(isWilling && { automatic: 'failure' as const }),
        },
      };
    });
    if (parts.length > 0) {
      const done = valueOf(
        ctx,
        await combat.blast(ctx, {
          attacker: casting.caster,
          targets,
          save,
          half,
          parts,
        }),
      );
      return done.map(({ id, save: test, damage }) => ({
        ...nothing(id),
        affected: !test.result?.success,
        test,
        damage,
      }));
    }
    const outcomes: SpellOutcome[] = [];
    for (const { id, situation } of targets) {
      const test = valueOf(
        ctx,
        await combat.save(ctx, id, { ...save, situation }),
      );
      const affected = !test.result?.success;
      outcomes.push({ ...nothing(id), affected, test });
    }
    return outcomes;
  }

  /** What needs no roll to reach its targets. */
  private async bestow(
    ctx: Context<C>,
    { casting, spell, parts, mark, reached }: Work,
    times: number,
  ): Promise<SpellOutcome[]> {
    const { combat } = this;
    const { caster: id, ability } = casting;
    const outcomes: SpellOutcome[] = [];
    let { restores = 0 } = spell;
    for (const target of new Set(reached.map((one) => one.id))) {
      if (spell.dispels) {
        const around = this.map?.around(ctx.value, target) ?? [];
        outcomes.push(await this.dispel(ctx, casting, target, around));
        continue;
      }
      const outcome: SpellOutcome = { ...nothing(target), affected: true };
      if (spell.trigger?.on === 'strike') {
        this.strengthen(ctx, parts, target);
      } else if (parts.length > 0) {
        // The darts strike together: one wound.
        const darts = reached.filter((one) => one.id === target);
        outcome.damage = valueOf(
          ctx,
          await combat.damage(ctx, {
            target,
            attacker: id,
            spell: { ...mark, hit: false },
            parts: darts.flatMap(() => parts),
          }),
        );
      }
      const { healing, temporary, revives, stabilizes, cures, lifts } = spell;
      const { ends = [], refreshes } = spell;
      if (revives !== undefined) {
        combat.change(ctx, target, (value) =>
          revive(value, revives === 'all' ? value.hitPoints.max : revives),
        );
      }
      if (stabilizes) combat.change(ctx, target, stabilize);
      for (const condition of cures ?? []) {
        combat.change(ctx, target, (value) =>
          hasCondition(value, condition)
            ? removeCondition(value, condition)
            : value,
        );
      }
      if (lifts) {
        const { effects } = findCombatant(ctx.value, target);
        for (const { id: curse, source, data } of effects) {
          if (data['curse'] !== true) continue;
          combat.change(ctx, target, (value) =>
            endEffect(value, curse, source),
          );
        }
      }
      for (const effect of ends) {
        combat.change(ctx, target, (value) => endEffect(value, effect));
      }
      if (refreshes !== undefined) {
        combat.change(ctx, target, (value) => exhaust(value, -refreshes));
      }
      if (healing) {
        const { abilities } = findCombatant(ctx.value, id).creature;
        outcome.healing = valueOf(
          ctx,
          await combat.heal(ctx, {
            target,
            dice: grown(healing, times),
            bonuses: healing.ability
              ? [abilityBonus({ abilities }, ability)]
              : [],
          }),
        );
      }
      if (restores > 0) {
        const { max, current } = findCombatant(ctx.value, target).hitPoints;
        const share = reached.find((one) => one.id === target)?.share;
        const value = Math.min(restores, share ?? max - current);
        restores -= value;
        if (value > 0) {
          const bonuses = [{ label: mark.id, value }];
          outcome.healing = valueOf(
            ctx,
            await combat.heal(ctx, { target, bonuses }),
          );
        }
      }
      if (temporary) {
        const { total } = rollDice(grown(temporary, times), combat.roller);
        combat.change(ctx, target, (value) => grantTemporary(value, total));
      }
      outcomes.push(outcome);
    }
    return outcomes;
  }

  /** Adds the damage of a spell to that of the attack it follows. */
  private strengthen(ctx: Context<C>, parts: Work['parts'], target: string) {
    const { type: victim = 'humanoid' } = findCombatant(
      ctx.value,
      target,
    ).creature;
    const added = parts
      .filter(({ types }) => !types || types.includes(victim))
      .map(({ dice, type }) => ({ dice, type }));
    ctx.update((draft) => {
      const { request } = (draft as CombatState).pending.attack as Attack;
      request.added = [...(request.added ?? []), ...added];
    });
  }

  /**
   * Ends the spells that go on on a creature, and the areas of these keys. One
   * above the level of the casting takes a check.
   */
  private async dispel(
    ctx: Context<C>,
    { caster: id, ability, level }: Casting,
    target: string,
    keys: readonly string[],
  ): Promise<SpellOutcome> {
    const { combat } = this;
    // There is one as soon as there are keys.
    const map = this.map as MagicMap<C>;
    const effectsOn = () =>
      Object.hasOwn(ctx.value.combatants, target)
        ? findCombatant(ctx.value, target).effects
        : [];
    type Ongoing = Pick<Dispelled, 'spell' | 'source' | 'level'> & {
      isThere(): boolean;
      end(): void;
    };
    const ongoing: Ongoing[] = [
      ...effectsOn().flatMap(({ id: spell, source, level: at }) =>
        at === undefined
          ? []
          : [
              {
                spell,
                source,
                level: at,
                isThere: () =>
                  effectsOn().some(
                    (one) => one.id === spell && one.source === source,
                  ),
                end: () =>
                  combat.change(ctx, target, (value) =>
                    endEffect(value, spell, source),
                  ),
              },
            ],
      ),
      ...keys.flatMap((key) => {
        const spell = map.spellOf(ctx.value, key);
        if (!spell) return [];
        return [
          {
            ...spell,
            isThere: () => map.spellOf(ctx.value, key) !== null,
            end: () => map.end(ctx, key),
          },
        ];
      }),
    ];

    const dispelled: Dispelled[] = [];
    for (const { isThere, end, ...spell } of ongoing) {
      const { spell: name } = spell;
      const { undispellable = false } = Object.hasOwn(this.spells, name)
        ? this.spells[name]
        : {};
      if (undispellable === true || level < Number(undispellable)) continue;
      // It may have gone with the one before.
      if (!isThere()) continue;
      let test: CombatTest | null = null;
      if (spell.level > level) {
        const caster = findCombatant(ctx.value, id);
        const difficulty = DISPEL_DIFFICULTY + spell.level;
        const check = abilityCheck(caster.creature, ability, { difficulty });
        test = valueOf(ctx, await combat.test(ctx, combatTest(caster, check)));
      }
      const ended = test === null || test.result?.success === true;
      if (ended) end();
      dispelled.push({ ...spell, test, ended });
    }
    const affected = dispelled.some(({ ended }) => ended);
    return { ...nothing(target), affected, dispelled };
  }
}

/** Refuses a second slot in the same turn. */
function checkSlot<C extends CombatState>(
  ctx: Context<C>,
  { caster: id, way }: Pick<CastingPlan, 'caster' | 'way'>,
): void {
  const { effects } = findCombatant(ctx.value, id);
  if (way === 'slot' && effects.some((one) => one.id === SLOT_USED)) {
    ctx.refuse({ code: 'combat.slot-used', detail: { id } });
  }
}

/** What the ways to resolve a spell share. */
interface Work {
  casting: Casting;
  spell: Spell;
  parts: (Pick<SpellDamage, 'type' | 'types'> & {
    dice: Dice;
    /** How many dice may be added. */
    bursts: number;
  })[];
  mark: SpellMark;
  /** The targets that it may affect. */
  reached: SpellTarget[];
}

const markOf = ({ spell: id, level }: CastingPlan): SpellMark => ({
  id,
  level,
});

const nothing = (id: string): SpellOutcome => ({
  id,
  affected: false,
  test: null,
  damage: null,
  healing: null,
});

const plus = ({ modifier, ...dice }: Dice, added: number): Dice => ({
  ...dice,
  modifier: modifier + added,
});

/** A spell without what it does, only what its effects are made with. */
const bare = ({
  id,
  level,
  school,
  classes,
  range,
  components,
  area,
  concentration,
  duration,
  again,
  undone,
  immune,
  definition,
  definitions,
}: Spell): Spell => ({
  ...{ id, level, school, classes, range, components, area },
  ...{ concentration, duration, again, undone, immune },
  ...{ definition, definitions },
});

/** The option of a casting; the first one by default. */
function chosenOption(
  { id, options }: Spell,
  asked: string | undefined,
): string | undefined {
  const { [0]: first } = Object.keys(options ?? {});
  const option = asked ?? first;
  if (option !== undefined && !Object.hasOwn(options ?? {}, option)) {
    throw new Error(`"${id}" has no option "${option}"`);
  }
  return option;
}

/** Whether a spell can do something to a creature. */
function isOpen(
  { targets, immune, revives, stabilizes }: Spell,
  target: Combatant,
  casting: CastingPlan,
): boolean {
  const { dead, creature, hitPoints } = target;
  const { types } = targets ?? {};
  return (
    dead === (revives !== undefined) &&
    !(stabilizes && hitPoints.current > 0) &&
    (!types || types.includes(creature.type ?? 'humanoid')) &&
    !immune?.(target, casting)
  );
}

/** The dice that the highest ones give, up to a number, theirs included. */
function burst(
  { dice: { faces }, rolls }: DamagePart,
  most: number,
  roller: Roller,
): number[] {
  const added: number[] = [];
  let waiting = rolls.filter((roll) => roll === faces).length;
  while (waiting > 0 && added.length < most) {
    const { total } = rollDice(`1d${faces}`, roller);
    added.push(total);
    waiting += total === faces ? 0 : -1;
  }
  return added;
}

const reachOf = ({ range, trigger, weapon }: Spell): number => {
  // As far as the attack.
  if (weapon || trigger?.on === 'strike') return Infinity;
  if (range === 'self') return 0;
  return range === 'touch' ? TOUCH : range;
};

function checkRange(
  ctx: { refuse(reason: CombatRefusal): never },
  distance: number,
  max: number,
): void {
  if (!(distance >= 0)) throw new Error(`Invalid distance: ${distance}`);
  if (distance > max) {
    ctx.refuse({ code: 'combat.out-of-range', detail: { distance, max } });
  }
}

/** Whether a source gives a spell, cast that way. */
function knows(
  { cantrips, prepared, book = [], free: uses = {} }: Spellcasting,
  { level }: Spell,
  id: string,
  { ritual, free }: { ritual: boolean; free: boolean },
): boolean {
  if (free) return Object.hasOwn(uses, id);
  if (level === 0) return cantrips.includes(id);
  return prepared.includes(id) || (ritual && book.includes(id));
}

/** When the effect of a spell cast now ends. */
export function untilOf(
  state: Readonly<CombatState>,
  caster: string,
  { duration }: Pick<Spell, 'duration'>,
  target = caster,
): Until | null {
  if (!duration || duration === 'dispelled') return null;
  if (!('turn' in duration)) return lasting(duration);
  if (isOutside(state)) return { seconds: ROUND };
  const { turn: phase, of } = duration;
  const { current, round } = state.turn;
  if (phase === 'this') return { id: current as string, round, phase: 'end' };
  const id = of === 'target' ? target : caster;
  return { id, round: nextRoundOf(state, id), phase };
}
