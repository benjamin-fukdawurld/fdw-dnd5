import { characterLevel, sizeGap, type Sheet } from '@fdw-dnd5/character';
import {
  attackOrder,
  damageOrder,
  findCombatant,
  formOf,
  grantTemporary,
  handsLeft,
  leftInRoll,
  nextRoundOf,
  reactInRoll,
  resolveDamage,
  spendInRoll,
  valueOf,
  type Attack,
  type BlastRequest,
  type Blasted,
  type Combat,
  type CombatState,
  type Combatant,
  type Context,
  type Damage,
  type EffectHook,
  type Result,
  type Trait,
} from '@fdw-dnd5/combat';
import {
  abilityModifier,
  d20Order,
  resolveD20,
  type Ability,
  type D20Kind,
  type DamageType,
} from '@fdw-dnd5/core';
import {
  HEROIC_INSPIRATION,
  ask,
  hasCondition,
  inspire,
  lasting,
  resourceLeft,
  type ActiveEffect,
  type Condition,
  type EffectInput,
} from '@fdw-dnd5/effects';
import { after } from '@fdw-kit/pipeline';
import { rollDice } from '@fdw-tgk/dice';
import type { FeatId } from './feats.js';
import { SPECIES } from './species.js';

const BREATH_LEVELS = [1, 5, 11, 17];
const THUNDER_RANGE = 60;
const FATE_RANGE = 60;
/** The highest 2d4. */
const FATE_MAX = 8;
const TEN_MINUTES = lasting({ amount: 10, unit: 'minute' });

/** What the resistance of a shadow leaves out: psychic and radiant damage. */
const SHADOWED: readonly DamageType[] = [
  'acid',
  'bludgeoning',
  'cold',
  'fire',
  'force',
  'lightning',
  'necrotic',
  'piercing',
  'poison',
  'slashing',
  'thunder',
];

const [{ options: DRAGONS }] = SPECIES.dragonborn.choices;

const always = () => ({});

const uses =
  (on: string, max?: number) =>
  ({ proficiencyBonus }: Sheet) => ({
    max: max ?? proficiencyBonus,
    recovers: [{ on, amount: 'all' }],
  });

/** Asks whether to use a feature on someone, when it costs no reaction. */
async function offers(
  { decide }: Pick<Combat, 'decide'>,
  creature: string,
  source: string,
  option: string,
  signal: AbortSignal | undefined,
): Promise<boolean> {
  const question = { creature, source, options: [option], min: 1, max: 1 };
  return (await ask(decide, 'choice', question, signal)) !== null;
}

/** Advantage on a kind of test, for some abilities or against a condition. */
function better(
  id: string,
  kind: D20Kind,
  { abilities, against }: { abilities?: Ability[]; against?: Condition },
): Trait {
  return {
    effect: always,
    definition: {
      onTest: {
        apply: (ctx) => {
          const test = ctx.value;
          if (
            test.kind === kind &&
            (!abilities || abilities.includes(test.ability)) &&
            (!against || test.against.includes(against))
          ) {
            ctx.update((draft) => {
              draft.advantage.push(id);
            });
          }
        },
      },
    },
  };
}

/** The die that a goliath adds to the damage of a hit. */
function addedDie(
  id: string,
  faces: number,
  type: DamageType,
): EffectHook<Damage> {
  return {
    order: after(damageOrder.roll),
    apply: async (ctx, _effect, combat) => {
      const { strike, spell, target, bearers, critical } = ctx.value;
      const { attacker } = bearers;
      if (
        !(strike || spell?.hit) ||
        !attacker ||
        leftInRoll(ctx.value, attacker, id) < 1 ||
        resolveDamage(ctx.value).total === 0 ||
        !(await offers(combat, attacker.id, id, target, ctx.signal))
      ) {
        return;
      }
      spendInRoll(ctx, attacker, id);
      const dice = { count: 1, faces, modifier: 0 };
      const { rolls } = rollDice(
        { ...dice, count: critical ? 2 : 1 },
        combat.roller,
      );
      ctx.update((draft) => {
        draft.parts.push({ dice, type, bonuses: [], rolls, source: id });
      });
    },
  };
}

/** After the damage of a hit of the bearer that hurt someone still alive. */
function onHurtingHit(
  apply: (
    ctx: Context<CombatState>,
    combat: Combat,
    attack: Attack,
    fighters: { striker: Combatant; victim: Combatant },
  ) => Promise<void> | void,
): EffectHook<CombatState> {
  return {
    order: after(attackOrder.damage),
    apply: async (ctx, _effect, combat) => {
      const attack = ctx.value.pending.attack as Attack;
      const striker = findCombatant(ctx.value, attack.request.attacker);
      const victim = findCombatant(ctx.value, attack.request.target);
      if (
        attack.test?.result?.success &&
        attack.damage?.result?.total &&
        !victim.dead
      ) {
        await apply(ctx, combat, attack, { striker, victim });
      }
    },
  };
}

/**
 * Gives Heroic Inspiration, which who has it already may give to another
 * character that lacks it.
 */
async function gainInspiration(
  ctx: Context<CombatState>,
  { id: source }: ActiveEffect,
  combat: Combat,
  id: string,
): Promise<void> {
  const { combatants } = ctx.value;
  const lacks = ({ resources }: Combatant) =>
    resourceLeft(resources, HEROIC_INSPIRATION) === 0;
  let receiver = id;
  if (!lacks(combatants[id])) {
    const options = Object.keys(combatants).filter((other) => {
      const { creature, dead } = combatants[other];
      return !dead && 'classes' in creature && lacks(combatants[other]);
    });
    if (options.length === 0) return;
    const question = { creature: id, source, options, min: 1, max: 1 };
    const answer = await ask(combat.decide, 'choice', question, ctx.signal);
    if (!answer) return;
    [receiver] = answer;
  }
  combat.change(ctx, receiver, (value) => ({
    ...value,
    resources: inspire(value.resources),
  }));
}

const SPECIES_TRAITS = {
  'breath-weapon': {
    effect: (sheet) => {
      const ancestry = Object.entries(DRAGONS).find(([id]) =>
        sheet.features.includes(id),
      );
      const level = characterLevel(sheet);
      const count = BREATH_LEVELS.filter((from) => level >= from).length;
      const constitution = abilityModifier(sheet.abilities.constitution);
      return {
        data: {
          type: ancestry?.[1].resistances?.[0] ?? null,
          dice: `${count}d10`,
          difficulty: 8 + constitution + sheet.proficiencyBonus,
        },
      };
    },
    resource: uses('long-rest'),
  },
  'draconic-flight': { resource: uses('long-rest', 1) },
  'dwarven-resilience': better('dwarven-resilience', 'save', {
    against: 'poisoned',
  }),
  stonecunning: { resource: uses('long-rest') },
  'fey-ancestry': better('fey-ancestry', 'save', { against: 'charmed' }),
  trance: { effect: () => ({ modifiers: { sleepless: true } }) },
  'gnomish-cunning': better('gnomish-cunning', 'save', {
    abilities: ['intelligence', 'wisdom', 'charisma'],
  }),
  'powerful-build': better('powerful-build', 'check', { against: 'grappled' }),
  'clouds-jaunt': { resource: uses('long-rest') },
  'fires-burn': {
    effect: always,
    resource: uses('long-rest'),
    definition: { onDamageDealt: addedDie('fires-burn', 10, 'fire') },
  },
  'frosts-chill': {
    effect: always,
    resource: uses('long-rest'),
    definition: {
      onDamageDealt: addedDie('frosts-chill', 6, 'cold'),
      onAttack: onHurtingHit((ctx, combat, { damage, request }) => {
        if (!damage?.parts.some(({ source }) => source === 'frosts-chill')) {
          return;
        }
        combat.apply(ctx, request.target, {
          id: 'chilled',
          source: request.attacker,
          until: {
            id: request.attacker,
            round: nextRoundOf(ctx.value, request.attacker),
            phase: 'start',
          },
          modifiers: { speed: -10 },
        });
      }),
    },
  },
  'hills-tumble': {
    effect: always,
    resource: uses('long-rest'),
    definition: {
      onAttack: onHurtingHit(
        async (ctx, combat, { request }, { striker, victim }) => {
          const { attacker, target } = request;
          if (
            resourceLeft(striker.resources, 'hills-tumble') < 1 ||
            hasCondition(victim, 'prone') ||
            sizeGap(formOf(victim), { size: 'large' }) > 0 ||
            !(await offers(
              combat,
              attacker,
              'hills-tumble',
              target,
              ctx.signal,
            ))
          ) {
            return;
          }
          valueOf(ctx, await combat.use(ctx, attacker, 'hills-tumble'));
          await combat.knockProne(ctx, target, attacker);
        },
      ),
    },
  },
  'stones-endurance': {
    effect: ({ abilities }) => ({
      data: { bonus: abilityModifier(abilities.constitution) },
    }),
    resource: uses('long-rest'),
    definition: {
      onDamageTaken: {
        apply: async (ctx, { id, data }, { decide, roller }) => {
          const { target } = ctx.value.bearers;
          if (
            leftInRoll(ctx.value, target, id) < 1 ||
            resolveDamage(ctx.value).total === 0 ||
            !(await reactInRoll(ctx, target, id, decide))
          ) {
            return;
          }
          spendInRoll(ctx, target, id);
          const { total } = rollDice('1d12', roller);
          const value = Math.max(0, total + (data['bonus'] as number));
          ctx.update((draft) => {
            draft.reductions.push({ label: id, value });
          });
        },
      },
    },
  },
  'storms-thunder': {
    effect: always,
    resource: uses('long-rest'),
    definition: {
      onHurt: {
        apply: async (ctx, { id }, combat) => {
          const { damage, attack } = ctx.value.pending;
          const { attacker, target, strike } = damage as Damage;
          const { combatants } = ctx.value;
          if (
            attacker === null ||
            attacker === target ||
            !Object.hasOwn(combatants, attacker) ||
            combatants[attacker].dead ||
            resourceLeft(combatants[target].resources, id) < 1
          ) {
            return;
          }
          // Without a map, only an attack says how far it comes from.
          const distance =
            combat.distance(ctx.value, target, attacker) ??
            (strike && attack ? attack.request.distance : 0);
          if (
            distance > THUNDER_RANGE ||
            !(await combat.react(ctx, target, id, attacker))
          ) {
            return;
          }
          valueOf(ctx, await combat.use(ctx, target, id));
          const thunder = await combat.damage(ctx, {
            target: attacker,
            attacker: target,
            parts: [{ dice: '1d8', type: 'thunder' }],
          });
          valueOf(ctx, thunder);
        },
      },
    },
  },
  'large-form': {
    resource: uses('long-rest', 1),
    // Not that of the feature, but of the form it gives: see `growLarge`.
    definition: better('large-form', 'check', { abilities: ['strength'] })
      .definition,
  },
  brave: better('brave', 'save', { against: 'frightened' }),
  'halfling-nimbleness': { effect: () => ({ modifiers: { nimble: true } }) },
  luck: {
    effect: always,
    definition: {
      onTest: {
        // Before Heroic Inspiration, which would be wasted on a 1.
        order: after(d20Order.roll, 0.5),
        apply: (ctx, _effect, { roller }) => {
          const index = ctx.value.rolls.indexOf(1);
          if (index === -1) return;
          const { total } = rollDice('1d20', roller);
          ctx.update((draft) => {
            draft.rolls[index] = total;
          });
        },
      },
    },
  },
  'naturally-stealthy': {
    effect: () => ({ modifiers: { hidesBehind: true } }),
  },
  resourceful: {
    effect: always,
    definition: { onEvent: { 'long-rest': gainInspiration } },
  },
  'adrenaline-rush': { resource: uses('short-rest') },
  'relentless-endurance': {
    effect: always,
    resource: uses('long-rest', 1),
    definition: {
      onDamageTaken: {
        order: after(damageOrder.resolve),
        apply: async (ctx, { id }, combat) => {
          const { hitPoints, bearers, target } = ctx.value;
          const { current, max, temporary } = hitPoints;
          const beyond = resolveDamage(ctx.value).total - temporary - current;
          if (
            current === 0 ||
            beyond < 0 ||
            beyond >= max ||
            leftInRoll(ctx.value, bearers.target, id) < 1 ||
            !(await offers(combat, target, id, target, ctx.signal))
          ) {
            return;
          }
          spendInRoll(ctx, bearers.target, id);
          ctx.update((draft) => {
            draft.survives = true;
          });
        },
      },
    },
  },
} satisfies Record<string, Trait>;

const FEAT_TRAITS = {
  alert: {
    effect: ({ proficiencyBonus }) => ({ data: { bonus: proficiencyBonus } }),
    definition: {
      onTest: {
        apply: (ctx, { id, data }) => {
          if (ctx.value.purpose !== 'initiative') return;
          ctx.update((draft) => {
            draft.bonuses.push({ label: id, value: data['bonus'] as number });
          });
        },
      },
    },
  },
  'savage-attacker': {
    effect: always,
    resource: uses('each-turn', 1),
    definition: {
      onDamageDealt: {
        apply: async (ctx, { id }, combat) => {
          const { strike, bearers, parts, target } = ctx.value;
          const { attacker } = bearers;
          if (
            !strike ||
            !attacker ||
            strike.weapon.category === 'unarmed' ||
            parts[0].dice.count === 0 ||
            leftInRoll(ctx.value, attacker, id) < 1 ||
            !(await offers(combat, attacker.id, id, target, ctx.signal))
          ) {
            return;
          }
          spendInRoll(ctx, attacker, id);
          ctx.update((draft) => {
            draft.parts[0].attempts = 2;
          });
        },
      },
    },
  },
  grappler: {
    effect: () => ({ modifiers: { dragsFreely: true } }),
    resource: uses('each-turn', 1),
    definition: {
      onTest: {
        apply: (ctx, { id }) => {
          const { kind, roller, target } = ctx.value;
          const isHeld = target?.effects.some(
            ({ conditions, source }) =>
              conditions.includes('grappled') && source === roller.id,
          );
          if (kind !== 'attack' || !isHeld) return;
          ctx.update((draft) => {
            draft.advantage.push(id);
          });
        },
      },
      onAttack: {
        order: after(attackOrder.damage),
        apply: async (ctx, { id }, combat) => {
          const { request, test } = ctx.value.pending.attack as Attack;
          const { attacker, target, distance, cost = 'action' } = request;
          const striker = findCombatant(ctx.value, attacker);
          const victim = findCombatant(ctx.value, target);
          const isHeld = victim.effects.some(
            ({ conditions, source }) =>
              conditions.includes('grappled') && source === attacker,
          );
          if (
            !test?.result?.success ||
            test.weapon?.category !== 'unarmed' ||
            cost !== 'action' ||
            request.extra ||
            victim.dead ||
            isHeld ||
            handsLeft(ctx.value, attacker) < 1 ||
            sizeGap(formOf(victim), formOf(striker)) > 1 ||
            resourceLeft(striker.resources, id) < 1 ||
            !(await offers(combat, attacker, id, target, ctx.signal))
          ) {
            return;
          }
          valueOf(ctx, await combat.use(ctx, attacker, id));
          const grapple = { attacker, target, distance, cost: null };
          valueOf(ctx, await combat.grapple(ctx, grapple));
        },
      },
    },
  },
  archery: {
    effect: always,
    definition: {
      onTest: {
        apply: (ctx, { id }) => {
          if (!ctx.value.weapon?.ranged) return;
          ctx.update((draft) => {
            draft.bonuses.push({ label: id, value: 2 });
          });
        },
      },
    },
  },
  defense: { effect: () => ({ modifiers: { armored: 1 } }) },
  'great-weapon-fighting': {
    effect: always,
    definition: {
      onDamageDealt: {
        apply: (ctx) => {
          const { strike } = ctx.value;
          if (!strike?.twoHands || strike.thrown) return;
          const { ranged, properties, versatile } = strike.weapon;
          if (ranged || !(properties.includes('two-handed') || versatile)) {
            return;
          }
          ctx.update((draft) => {
            draft.minimum = Math.max(draft.minimum, 3);
          });
        },
      },
    },
  },
  'two-weapon-fighting': {
    effect: always,
    definition: {
      onDamageDealt: {
        apply: (ctx) => {
          const { strike } = ctx.value;
          // A penalty is already there.
          if (strike?.extra !== 'light' || strike.ability.value <= 0) return;
          const { ability } = strike;
          ctx.update((draft) => {
            draft.parts[0].bonuses.push(ability);
          });
        },
      },
    },
  },
  'boon-of-combat-prowess': {
    effect: always,
    resource: uses('turn-start', 1),
    definition: {
      onTest: {
        order: after(d20Order.resolve),
        apply: async (ctx, { id }, combat) => {
          const { kind, result, roller, target } = ctx.value;
          if (
            kind !== 'attack' ||
            !target ||
            result?.success !== false ||
            leftInRoll(ctx.value, roller, id) < 1 ||
            !(await offers(combat, roller.id, id, target.id, ctx.signal))
          ) {
            return;
          }
          spendInRoll(ctx, roller, id);
          ctx.update((draft) => {
            draft.automatic = 'success';
            draft.result = resolveD20(draft);
          });
        },
      },
    },
  },
  'boon-of-dimensional-travel': { effect: always },
  'boon-of-fate': {
    effect: always,
    resource: () => ({
      max: 1,
      recovers: [
        { on: 'initiative', amount: 'all' },
        { on: 'short-rest', amount: 'all' },
      ],
    }),
    definition: {
      onWitnessed: {
        // Once the one who rolls has done what it could.
        order: after(d20Order.resolve, 2),
        apply: async (ctx, { id }, combat, witness) => {
          const test = ctx.value;
          const { success } = resolveD20(test);
          if (
            success === null ||
            (witness.distance ?? 0) > FATE_RANGE ||
            leftInRoll(test, witness, id) < 1
          ) {
            return;
          }
          const sign = success ? -1 : 1;
          const changed = (value: number) => ({
            ...test,
            bonuses: [...test.bonuses, { label: id, value }],
          });
          // Only when it may change something.
          if (resolveD20(changed(sign * FATE_MAX)).success === success) return;
          const option = success ? 'penalty' : 'bonus';
          if (!(await offers(combat, witness.id, id, option, ctx.signal))) {
            return;
          }
          spendInRoll(ctx, witness, id);
          const { total } = rollDice('2d4', combat.roller);
          const { bonuses, ...rest } = changed(sign * total);
          ctx.update((draft) => {
            draft.bonuses = bonuses;
            draft.result = resolveD20({ ...rest, bonuses });
          });
        },
      },
    },
  },
  'boon-of-irresistible-offense': {
    effect: ({ abilities, raised }) => {
      const [ability] = raised['boon-of-irresistible-offense'] ?? [];
      return {
        modifiers: { pierces: ['bludgeoning', 'piercing', 'slashing'] },
        data: { amount: ability ? abilities[ability] : 0 },
      };
    },
    definition: {
      onDamageDealt: {
        apply: (ctx, { id, data }) => {
          if (ctx.value.strike?.natural !== 20) return;
          ctx.update((draft) => {
            draft.parts[0].bonuses.push({
              label: id,
              value: data['amount'] as number,
            });
          });
        },
      },
    },
  },
  /** Read by the casting of `@fdw-dnd5/magic`. */
  'boon-of-spell-recall': {
    effect: () => ({ modifiers: { recallsSlots: 4 } }),
  },
  'boon-of-the-night-spirit': {
    effect: always,
    definition: {
      onDamageTaken: {
        apply: (ctx) => {
          if (!ctx.value.shaded) return;
          ctx.update((draft) => {
            draft.defenses.resistances = [
              ...draft.defenses.resistances,
              ...SHADOWED,
            ];
          });
        },
      },
    },
  },
} satisfies Partial<Record<FeatId, Trait>>;

/**
 * What the traits of the species and the feats do in a fight, for `combatantOf`
 * and for `Combat`. Those that only change the sheet are not there, nor those
 * that wait for the spells or the rests.
 */
export const TRAITS: Readonly<
  Record<keyof typeof SPECIES_TRAITS | keyof typeof FEAT_TRAITS, Trait>
> = { ...SPECIES_TRAITS, ...FEAT_TRAITS };

/** The effect of a trait on a creature; throws without it. */
function traitOf(state: CombatState, id: string, trait: keyof typeof TRAITS) {
  const { effects } = findCombatant(state, id);
  const found = effects.find((effect) => effect.id === trait);
  if (!found) throw new Error(`"${id}" does not have "${trait}"`);
  return found;
}

/** Uses a trait as a bonus action, and puts its effect for 10 minutes. */
function useAsBonus<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  trait: keyof typeof TRAITS,
  effect?: Omit<EffectInput, 'id' | 'source' | 'until'>,
): Promise<Result<void>> {
  return combat.action(ctx, trait, async (child) => {
    valueOf(child, await combat.use(child, id, trait));
    valueOf(child, await combat.spend(child, id, 'bonusAction'));
    if (!effect) return;
    const lasts = { ...effect, id: trait, source: id, until: TEN_MINUTES };
    valueOf(child, await combat.resize(child, id, lasts));
  });
}

/**
 * The breath of a dragonborn, in place of an attack. The game gives who is in
 * the cone of 15 feet or the line of 30 feet.
 */
export function breathe<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
  targets: BlastRequest['targets'],
): Promise<Result<Blasted[]>> {
  return combat.action(ctx, 'breath-weapon', async (child) => {
    valueOf(child, await combat.use(child, id, 'breath-weapon'));
    const { data } = traitOf(child.value, id, 'breath-weapon');
    if (data['type'] === null) throw new Error(`"${id}" has no ancestry`);
    valueOf(child, await combat.spendAttack(child, id));
    const blast = await combat.blast(child, {
      attacker: id,
      targets,
      save: {
        ability: 'dexterity',
        difficulty: data['difficulty'] as number,
      },
      parts: [
        { dice: data['dice'] as string, type: data['type'] as DamageType },
      ],
    });
    return valueOf(child, blast);
  });
}

/**
 * The wings of a dragonborn, for 10 minutes. It folds them with `endEffect`;
 * `staysAloft` then says that it falls.
 */
export function spreadWings<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
): Promise<Result<void>> {
  return useAsBonus(combat, ctx, id, 'draconic-flight', {
    endsOn: ['incapacitated'],
    modifiers: { speeds: { fly: 'walk' } },
  });
}

/** The tremorsense of a dwarf on stone, which the game checks. */
export function senseStone<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
): Promise<Result<void>> {
  return useAsBonus(combat, ctx, id, 'stonecunning', {
    modifiers: { senses: { tremorsense: 60 } },
  });
}

/** The large form of a goliath; on a map, refused without the room for it. */
export function growLarge<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
): Promise<Result<void>> {
  return useAsBonus(combat, ctx, id, 'large-form', {
    modifiers: { size: 'large', speed: 10 },
  });
}

/**
 * Pays for the teleportation of a goliath. The game then moves it, up to 30
 * feet, to a free space that it sees: `Space.teleport` on a map.
 */
export function cloudsJaunt<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
): Promise<Result<void>> {
  return useAsBonus(combat, ctx, id, 'clouds-jaunt');
}

/** The Dash of an orc as a bonus action, with its temporary hit points. */
export function adrenalineRush<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
): Promise<Result<void>> {
  return combat.action(ctx, 'adrenaline-rush', async (child) => {
    valueOf(child, await combat.use(child, id, 'adrenaline-rush'));
    valueOf(child, await combat.dash(child, id, 'bonusAction'));
    combat.change(child, id, (value) =>
      grantTemporary(value, value.creature.proficiencyBonus),
    );
  });
}

/**
 * Allows the teleportation of the Boon of Dimensional Travel, right after the
 * Attack or the Magic action: the attacks left are lost. The game then moves the creature,
 * as for `cloudsJaunt`.
 */
export function blinkSteps<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
): Promise<Result<void>> {
  return combat.action(ctx, 'boon-of-dimensional-travel', async (child) => {
    traitOf(child.value, id, 'boon-of-dimensional-travel');
    if (
      child.value.turn.current !== id ||
      !findCombatant(child.value, id).budget.followUp
    ) {
      child.refuse({ code: 'combat.no-follow-up', detail: { id } });
    }
    combat.change(child, id, (value) => ({
      ...value,
      budget: { ...value.budget, followUp: null, attacks: 0 },
    }));
  });
}

/**
 * Turns invisible as a bonus action, in dim light or darkness, until it acts:
 * the Boon of the Night Spirit.
 */
export function mergeWithShadows<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
  id: string,
): Promise<Result<void>> {
  return combat.action(ctx, 'boon-of-the-night-spirit', async (child) => {
    traitOf(child.value, id, 'boon-of-the-night-spirit');
    if (!combat.isShaded(child.value, id)) {
      child.refuse({ code: 'combat.lit', detail: { id } });
    }
    valueOf(child, await combat.spend(child, id, 'bonusAction'));
    combat.apply(child, id, {
      id: 'merged-with-shadows',
      source: id,
      endsOn: ['acts', 'attacks'],
      conditions: ['invisible'],
    });
  });
}
