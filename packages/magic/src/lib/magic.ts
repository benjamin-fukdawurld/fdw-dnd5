import {
  abilityBonus,
  abilityCheck,
  type Creature,
  type Spellcasting,
} from '@fdw-dnd5/character';
import {
  attackedOrder,
  canSee,
  combatTest,
  concentrate,
  concentrationOf,
  coverBonus,
  currentArmorClass,
  endConcentration,
  endEffect,
  findCombatant,
  grantTemporary,
  handsLeft,
  holdsNothing,
  hurtOrder,
  isOutside,
  nextRoundOf,
  passTime,
  statusOf,
  untilNextTurn,
  valueOf,
  type Combat,
  type CombatRefusal,
  type CombatState,
  type CombatTest,
  type Combatant,
  type Context,
  type Damage,
  type Dispelled,
  type EffectDefinition,
  type Result,
  type SpellMark,
  type SpellOutcome,
  type SpellTarget,
} from '@fdw-dnd5/combat';
import { resolveD20 } from '@fdw-dnd5/core';
import {
  ROUND,
  ask,
  conditionsOf,
  isIncapacitated,
  lasting,
  modifiersOf,
  type Until,
} from '@fdw-dnd5/effects';
import { Pipeline, after, defineOrders } from '@fdw-kit/pipeline';
import { parseDice, rollDice, type Dice } from '@fdw-tgk/dice';
import {
  isLong,
  leftOf,
  planOf,
  readiedOf,
  resumed,
  roundsOf,
  waysOf,
} from './casting.js';
import { findSpell } from './preparation.js';
import { spellSlotsOf } from './slots.js';
import { cantripGrowth, spellAttackTest, spellDifficulty } from './tests.js';
import type {
  CastRequest,
  Casting,
  CastingPlan,
  MagicMap,
  ReadyRequest,
  ReleaseRequest,
  Spell,
  SpellDice,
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
  { level, targets, damage, healing, temporary, ...spell }: Spell,
) {
  if (!Number.isInteger(level) || level < 0 || level > 9) {
    throw new Error(`Invalid level of "${id}": ${level}`);
  }
  const { count = 1 } = targets ?? {};
  if (!Number.isInteger(count) || count < 1) {
    throw new Error(`Invalid targets of "${id}": ${count}`);
  }
  if (spell.lasting && !spell.area) {
    throw new Error(`"${id}" has no area to last`);
  }
  if (spell.trigger && spell.time !== 'reaction') {
    throw new Error(`"${id}" is no reaction`);
  }
  // They would be under the same name.
  if (spell.lasting?.inside && spell.effect) {
    throw new Error(`"${id}" has two effects`);
  }
  for (const dice of [...(damage ?? []), healing, temporary]) {
    if (dice) grown(dice, 1);
  }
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
      const { definition } = spell;
      if (definition) {
        // It only knows the state of a fight, which that of the game extends.
        combat.register({ ...definition, id } as EffectDefinition<C>);
      }
    }
    this.registerSteps();
    this.registerReactions();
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
      const run = await combat.resolve(child, 'casting', casting, (inner) =>
        combat.action(inner, `Release: ${plan.spell}`, async (last) => ({
          ...casting,
          outcomes: await this.resolve(last, casting, this.spells[plan.spell]),
        })),
      );
      return valueOf(child, run);
    });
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
   * then allows no saving throw.
   */
  affect(
    ctx: Context<C>,
    plan: CastingPlan,
    targets: readonly SpellTarget[],
    { unavoidable = false }: { unavoidable?: boolean } = {},
  ): Promise<Result<SpellOutcome[]>> {
    const { save, ...rest } = findSpell(this.spells, plan.spell);
    const spell = unavoidable ? rest : { ...rest, save };
    const casting = { ...plan, targets: [...targets], outcomes: [] };
    return this.combat.action(ctx, `Affect: ${plan.spell}`, (child) =>
      this.reach(child, casting, spell),
    );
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
      for (const other of Object.keys(child.value.combatants)) {
        combat.change(child, other, (value) => endEffect(value, spell, id));
      }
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
    const { ability } = source;
    const plan = {
      spell: spellId,
      caster: id,
      source: source.id,
      level,
      way,
      resource,
      ability,
      difficulty: spellDifficulty(caster.creature, ability),
    };
    return { plan, source };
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
  ): Casting {
    const { aimedAt, distance = 0 } = request;
    const spell = this.spells[plan.spell];
    const max = reachOf(spell);
    if (aimedAt !== undefined) {
      if (!spell.dispels) throw new Error(`"${plan.spell}" ends no spell`);
      if (!this.map?.spellOf(ctx.value, aimedAt)) {
        ctx.refuse({ code: 'combat.no-effect', detail: { id: aimedAt } });
      }
      checkRange(ctx, distance, max);
      return { ...plan, aimedAt, targets: [], outcomes: [] };
    }
    const targets = this.aim(ctx, plan, source, request);
    const caster = findCombatant(ctx.value, plan.caster);
    if (spell.area) checkRange(ctx, distance, max);
    for (const target of targets) {
      this.checkTarget(ctx, spell, caster, target);
      if (!spell.area) checkRange(ctx, target.distance ?? 0, max);
    }
    return { ...plan, targets, outcomes: [] };
  }

  /** The targets, one for each dart or ray, with their distances. */
  private aim(
    ctx: Context<C>,
    { caster: id, spell: spellId, level }: CastingPlan,
    source: Spellcasting,
    request: ReleaseRequest,
  ): SpellTarget[] {
    const spell = this.spells[spellId];
    const self = spell.range === 'self' && !spell.area;
    const given = request.targets ?? (self ? [id] : []);
    const asked = given.map((target) => ({
      ...(typeof target === 'string' ? { id: target } : target),
    }));
    for (const target of asked) {
      target.distance ??=
        this.combat.distance(ctx.value, id, target.id) ?? TOUCH;
    }
    if (spell.area) return asked;

    const { count = 1, more = 0, repeat = false } = spell.targets ?? {};
    const { creature } = findCombatant(ctx.value, id);
    const max = count + more * this.growth(spell, level, creature, source);
    if (asked.length > max) {
      return ctx.refuse({
        code: 'combat.too-many-targets',
        detail: { count: asked.length, max },
      });
    }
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
    const { gear, effects, wielded, creature } = findCombatant(ctx.value, id);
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
    { attack, save, damage, targets, area }: Spell,
    caster: Combatant,
    { id, distance = 0, cover, unseen }: SpellTarget,
  ): void {
    const target = findCombatant(ctx.value, id);
    if (target.dead) {
      // An explosion does not choose.
      if (!area) ctx.refuse({ code: 'combat.dead', detail: { id } });
      return;
    }
    if (cover === 'total') {
      ctx.refuse({ code: 'combat.covered', detail: { target: id } });
    }
    const harms = attack !== undefined || save !== undefined || damage;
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
      return { casting, spell: this.spells[casting.spell] };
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
        if (resource !== null) {
          valueOf(ctx, await combat.use(ctx, id, resource));
        }
        if (way === 'slot') this.markSlot(ctx, id);
        // The attack of a spell still has what its casting ends.
        if (!spell.attack || readied !== undefined) {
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
        if (casting.readied !== undefined) {
          this.hold(ctx, casting);
          return ctx.next();
        }
        const outcomes = await this.resolve(ctx, casting, spell);
        ctx.update((draft) => {
          const { pending } = draft as CombatState;
          (pending.casting as Casting).outcomes = outcomes;
        });
        if (spell.attack) this.reveal(ctx, casting, spell);
        await ctx.next();
      },
    });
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
      const targets = isSelf ? [id] : [this.lineTo(ctx.value, id, because)];
      const ways = new Map<string, CastRequest>();
      for (const [name, way] of waysOf(findCombatant(ctx.value, id), spell)) {
        const request = { ...way, targets };
        if (!ways.has(name) && (await this.isPossible(ctx, id, spell, request)))
          ways.set(name, request);
      }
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

  /** What the spell does to each target. */
  private async resolve(
    ctx: Context<C>,
    casting: Casting,
    spell: Spell,
  ): Promise<SpellOutcome[]> {
    const { caster: id, spell: on } = casting;
    const { lasting } = spell;
    if (spell.concentration) {
      const until = untilOf(ctx.value, id, spell);
      const onCreatures = spell.effect !== undefined && !lasting;
      concentrate(this.combat, ctx, id, { on, until, onCreatures });
    }
    const { aimedAt } = casting;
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
  ): Promise<SpellOutcome[]> {
    const { combat } = this;
    const { caster: id, level } = casting;
    const { creature } = findCombatant(ctx.value, id);
    const source = this.sourceOf(ctx.value, casting);
    const times = this.growth(spell, level, creature, source);
    const until = untilOf(ctx.value, id, spell);

    const { types } = spell.targets ?? {};
    const reached = casting.targets.filter((target) => {
      const { dead, creature: victim } = findCombatant(ctx.value, target.id);
      return !dead && (!types || types.includes(victim.type ?? 'humanoid'));
    });
    const parts = (spell.damage ?? []).map((one) => ({
      dice: grown(one, times),
      type: one.type,
    }));
    const mark: SpellMark = { id: casting.spell, level };
    const work = { casting, spell, parts, mark, reached };

    let outcomes: SpellOutcome[];
    if (spell.attack) outcomes = await this.strike(ctx, work);
    else if (spell.save) outcomes = await this.force(ctx, work);
    else outcomes = await this.bestow(ctx, work, times);

    // Lost meanwhile, even by who paralyzes itself, it holds nothing any more.
    const isLost = () =>
      spell.concentration === true &&
      concentrationOf(findCombatant(ctx.value, id))?.data['on'] !==
        casting.spell;
    if (spell.prone) {
      for (const { id: target, affected } of outcomes) {
        const { dead } = findCombatant(ctx.value, target);
        if (affected && !dead) await combat.knockProne(ctx, target);
      }
    }
    if (spell.effect) {
      for (const target of new Set(
        outcomes.flatMap((one) => (one.affected ? [one.id] : [])),
      )) {
        if (isLost()) break;
        if (findCombatant(ctx.value, target).dead) continue;
        const { ability, repeat } = spell.save ?? {};
        combat.apply(ctx, target, {
          ...spell.effect,
          id: casting.spell,
          source: id,
          until,
          level,
          ...(ability &&
            repeat && {
              save: {
                ability,
                difficulty: casting.difficulty,
                phase: repeat,
              },
            }),
          ...(spell.concentration && { heldBy: id }),
        });
      }
    }
    // Everyone resisted.
    if (spell.concentration && spell.effect && holdsNothing(ctx.value, id)) {
      endConcentration(combat, ctx, id);
    }
    // Then those it does nothing to.
    const missed = casting.targets
      .filter((target) => !reached.includes(target))
      .map((target) => nothing(target.id));
    return [...outcomes, ...missed];
  }

  /** An attack roll for each target or ray. */
  private async strike(
    ctx: Context<C>,
    { casting, spell, parts, mark, reached }: Work,
  ): Promise<SpellOutcome[]> {
    const { combat } = this;
    const { caster: id, ability } = casting;
    const kind = spell.attack as 'melee' | 'ranged';
    const outcomes: SpellOutcome[] = [];
    for (const { distance = TOUCH, ...target } of reached) {
      const victim = findCombatant(ctx.value, target.id);
      // Killed by the ray before.
      if (victim.dead) {
        outcomes.push(nothing(target.id));
        continue;
      }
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
      const damage =
        affected && parts.length > 0
          ? valueOf(
              ctx,
              await combat.damage(ctx, {
                target: target.id,
                attacker: id,
                critical: made.result?.critical,
                spell: { ...mark, hit: true },
                parts,
              }),
            )
          : null;
      outcomes.push({ ...nothing(target.id), affected, test: made, damage });
    }
    return outcomes;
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
    } = spell.save as NonNullable<Spell['save']>;
    const save = {
      ability,
      difficulty: casting.difficulty,
      against: [
        ...(spell.effect?.conditions ?? []),
        ...(spell.prone ? (['prone'] as const) : []),
      ],
      spell: mark,
    };
    const targets = reached.map(({ id, cover, situation }) => {
      const shelter =
        cover && cover !== 'total' && ability === 'dexterity' && !ignoresCover
          ? [coverBonus(cover)]
          : [];
      const bonuses = [...(situation?.bonuses ?? []), ...shelter];
      return { id, situation: { ...situation, bonuses } };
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
    for (const target of new Set(reached.map((one) => one.id))) {
      if (spell.dispels) {
        const around = this.map?.around(ctx.value, target) ?? [];
        outcomes.push(await this.dispel(ctx, casting, target, around));
        continue;
      }
      const outcome: SpellOutcome = { ...nothing(target), affected: true };
      if (parts.length > 0) {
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
      const { healing, temporary } = spell;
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
      if (temporary) {
        const { total } = rollDice(grown(temporary, times), combat.roller);
        combat.change(ctx, target, (value) => grantTemporary(value, total));
      }
      outcomes.push(outcome);
    }
    return outcomes;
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
  parts: { dice: Dice; type: NonNullable<Spell['damage']>[number]['type'] }[];
  mark: SpellMark;
  /** The targets that it may affect. */
  reached: SpellTarget[];
}

const nothing = (id: string): SpellOutcome => ({
  id,
  affected: false,
  test: null,
  damage: null,
  healing: null,
});

const reachOf = ({ range }: Spell): number => {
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
  { duration }: Spell,
): Until | null {
  if (!duration) return null;
  if (!('turn' in duration)) return lasting(duration);
  if (isOutside(state)) return { seconds: ROUND };
  return {
    id: caster,
    round: nextRoundOf(state, caster),
    phase: duration.turn,
  };
}
