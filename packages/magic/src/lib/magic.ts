import {
  abilityBonus,
  type Creature,
  type Spellcasting,
} from '@fdw-dnd5/character';
import {
  canSee,
  concentrate,
  concentrationOf,
  coverBonus,
  endConcentration,
  endEffect,
  findCombatant,
  grantTemporary,
  handsLeft,
  holdsNothing,
  isOutside,
  nextRoundOf,
  passTime,
  statusOf,
  valueOf,
  type Combat,
  type CombatRefusal,
  type CombatState,
  type Combatant,
  type Context,
  type Cost,
  type EffectDefinition,
  type Result,
  type SpellMark,
  type SpellOutcome,
  type SpellTarget,
} from '@fdw-dnd5/combat';
import {
  ROUND,
  conditionsOf,
  isIncapacitated,
  lasting,
  modifiersOf,
  type Duration,
  type Until,
} from '@fdw-dnd5/effects';
import { Pipeline, defineOrders } from '@fdw-kit/pipeline';
import { parseDice, rollDice, type Dice } from '@fdw-tgk/dice';
import { findSpell } from './preparation.js';
import { spellSlotsOf } from './slots.js';
import { cantripGrowth, spellAttackTest, spellDifficulty } from './tests.js';
import type {
  CastRequest,
  Casting,
  CastingPlan,
  Spell,
  SpellDice,
  Spells,
} from './types.js';

/** The source of the middlewares this package registers. */
export const MAGIC_RULES = '@fdw-dnd5/magic';

/**
 * The steps of a casting: may it be cast, the action it takes, the slot it
 * uses, what it does. What stops it before `expend` spares the slot.
 */
export const castOrder = defineOrders(['check', 'act', 'expend', 'resolve']);

/** The effect of who has used a slot, until the end of the turn. */
export const SLOT_USED = 'slot-used';

const TOUCH = 5;
const RITUAL: Duration = { amount: 10, unit: 'minute' };

const isLong = (time: Cost | Duration): time is Duration =>
  typeof time === 'object';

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
  }

  /**
   * Casts a spell, and gives what it did to each target. A refusal undoes it
   * all. Whether a creature is willing, and what the data does not say, are up
   * to the game.
   */
  cast(
    ctx: Context<C>,
    id: string,
    spell: string,
    request: CastRequest = {},
  ): Promise<Result<Casting>> {
    const { combat } = this;
    return combat.action(ctx, `Cast: ${spell}`, async (child) => {
      const { plan, source } = this.prepare(child, id, spell, request);
      const targets = this.aim(child, plan, source, request);
      const casting: Casting = { ...plan, targets, outcomes: [] };
      this.checkCasting(child, casting, request);
      const run = await combat.resolve(
        child,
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
      return valueOf(child, run);
    });
  }

  /**
   * What a casting would be: at which level, with which slot. Refused when the
   * spell cannot be cast that way. Changes nothing.
   */
  plan(
    ctx: Context<C>,
    id: string,
    spell: string,
    request: CastRequest = {},
  ): CastingPlan {
    return this.prepare(ctx, id, spell, request).plan;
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

  /** The targets, one for each dart or ray, with their distances. */
  private aim(
    ctx: Context<C>,
    { caster: id, spell: spellId, level }: CastingPlan,
    source: Spellcasting,
    request: CastRequest,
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

  /** Refuses what the request makes impossible, whatever the effects do. */
  private checkCasting(
    ctx: Context<C>,
    casting: Casting,
    request: CastRequest,
  ): void {
    const spell = this.spells[casting.spell];
    const caster = findCombatant(ctx.value, casting.caster);
    this.checkComponents(ctx, spell, caster, casting, request);

    const max = reachOf(spell);
    if (spell.area) checkRange(ctx, request.distance ?? 0, max);
    for (const target of casting.targets) {
      this.checkTarget(ctx, spell, caster, target);
      if (!spell.area) checkRange(ctx, target.distance ?? 0, max);
    }
  }

  private checkComponents(
    ctx: Context<C>,
    { components }: Spell,
    caster: Combatant,
    { caster: id, source }: Casting,
    { materials = false }: CastRequest,
  ): void {
    const { gear, effects, wielded, creature } = caster;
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
        const { casting, spell } = read(ctx);
        const { caster: id, way } = casting;
        const { effects } = findCombatant(ctx.value, id);
        const { time = 'action' } = spell;
        if (!isOutside(ctx.value) && (way === 'ritual' || isLong(time))) {
          ctx.refuse({
            code: 'combat.too-long',
            detail: { spell: casting.spell },
          });
        }
        if (way === 'slot' && effects.some((one) => one.id === SLOT_USED)) {
          ctx.refuse({ code: 'combat.slot-used', detail: { id } });
        }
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
        const long = [
          ...(isLong(time) ? [time] : []),
          ...(way === 'ritual' ? [RITUAL] : []),
        ];
        valueOf(
          ctx,
          isLong(time) || time === 'action'
            ? await combat.magic(ctx, id)
            : await combat.spend(ctx, id, time),
        );
        // A long casting asks for concentration too.
        if (spell.concentration || long.length > 0) {
          endConcentration(combat, ctx, id);
        }
        for (const duration of long) passTime(combat, ctx, id, duration);
        await ctx.next();
      },
    });

    pipeline.use({
      label: 'Expend the slot',
      source,
      order: castOrder.expend,
      middleware: async (ctx) => {
        const { casting, spell } = read(ctx);
        const { caster: id, way, resource } = casting;
        if (resource !== null) {
          valueOf(ctx, await combat.use(ctx, id, resource));
        }
        const { current, round } = ctx.value.turn;
        if (way === 'slot' && current !== null) {
          combat.apply(ctx, id, {
            id: SLOT_USED,
            until: { id: current, round, phase: 'end' },
          });
        }
        // The attack of a spell still has what its casting ends.
        if (!spell.attack) this.reveal(ctx, casting, spell);
        await ctx.next();
      },
    });

    pipeline.use({
      label: 'Resolve the spell',
      source,
      order: castOrder.resolve,
      middleware: async (ctx) => {
        const { casting, spell } = read(ctx);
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
    const { caster: id, level, source: sourceId } = casting;
    const { creature } = findCombatant(ctx.value, id);
    const source = creature.spellcasting?.find(
      (one) => one.id === sourceId,
    ) as Spellcasting;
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
      const made = valueOf(ctx, await combat.test(ctx, test));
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
      const outcome = { ...nothing(target), affected: true };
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
