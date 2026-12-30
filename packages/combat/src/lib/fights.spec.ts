import { SIZES, sizeGap, type Creature, type Size } from '@fdw-dnd5/character';
import {
  CONDITIONS,
  createEffect,
  createResource,
  hasCondition,
  inspire,
  isIncapacitated,
  resourceLeft,
  type Decide,
} from '@fdw-dnd5/effects';
import { createGear, type Weapon } from '@fdw-dnd5/equipment';
import {
  defineOrders,
  replay,
  type IMiddlewareContext,
} from '@fdw-kit/pipeline';
import { randomRoller } from '@fdw-tgk/dice';
import * as fc from 'fast-check';
import {
  Combat,
  addCondition,
  createCombatant,
  exhaust,
  freeHands,
  grantTemporary,
  revive,
  type CombatRefusal,
  type CombatState,
  type CombatTest,
  type Combatant,
} from '../index.js';

/** Whole fights, at random: what must hold whatever the players do. */

const IDS = ['ana', 'bo', 'cy', 'dee'];
const ROUNDS = 12;

const weapon = (id: string, more: Partial<Weapon> = {}): Weapon => ({
  id,
  category: 'martial',
  ranged: false,
  damage: '1d8',
  damageType: 'slashing',
  properties: [],
  ...more,
});
const weapons = [
  weapon('sword', { versatile: '1d10', mastery: 'cleave' }),
  weapon('dagger', { properties: ['light'], mastery: 'nick' }),
  weapon('bite', { properties: ['natural'], mastery: 'topple' }),
  weapon('axe', {
    properties: ['thrown', 'light'],
    mastery: 'vex',
    range: { normal: 20, long: 60 },
  }),
  weapon('bow', {
    ranged: true,
    damageType: 'piercing',
    properties: ['ammunition', 'two-handed', 'loading'],
    mastery: 'slow',
    range: { normal: 80, long: 320 },
  }),
];

const creature = (id: string, score: number, size: Size): Creature => ({
  id,
  size,
  abilities: {
    strength: score,
    dexterity: score,
    constitution: score,
    intelligence: 10,
    wisdom: 10,
    charisma: 10,
  },
  proficiencyBonus: 2,
  saves: [],
  skills: {},
});

const fighters = fc
  .array(
    fc.record({
      score: fc.integer({ min: 6, max: 20 }),
      hitPoints: fc.integer({ min: 1, max: 40 }),
      deathSaves: fc.boolean(),
      attacksPerAction: fc.integer({ min: 1, max: 3 }),
      wielded: fc.constantFrom<string[]>(
        [],
        ['sword'],
        ['bow'],
        ['sword', 'axe'],
        ['dagger', 'axe'],
      ),
      arrows: fc.integer({ min: 0, max: 3 }),
      resistances: fc.subarray(['slashing', 'piercing', 'fire'] as const),
      immunities: fc.subarray(['poison', 'piercing'] as const),
      inspired: fc.boolean(),
      size: fc.constantFrom(...SIZES),
      underwater: fc.boolean(),
      speeds: fc.constantFrom({}, { fly: 60 }, { swim: 30, climb: 20 }),
    }),
    { minLength: 2, maxLength: IDS.length },
  )
  .map((all) =>
    all.map(
      (
        { score, size, arrows, inspired, resistances, immunities, ...input },
        index,
      ) =>
        createCombatant({
          ...input,
          effects: [createEffect({ id: 'bless', until: { seconds: 18 } })],
          resources: {
            ...(inspired && inspire({})),
            breath: createResource({
              max: 1,
              recovers: [{ on: 'turn-start', amount: 'all', recharge: 5 }],
            }),
          },
          creature: creature(IDS[index], score, size),
          gear: createGear({
            weapons,
            training: {
              armor: [],
              weapons: ['martial'],
              masteries: weapons.map(({ id }) => id),
            },
          }),
          ammunition: { bow: arrows },
          defenses: { resistances, immunities },
        }),
    ),
  );

// A number stands for a combatant: the one of that rank, modulo their count.
const who = fc.nat({ max: IDS.length - 1 });
const cost = fc.constantFrom('action', 'bonusAction', 'reaction');
const amount = fc.integer({ min: 0, max: 30 });

const action = fc.oneof(
  {
    weight: 5,
    arbitrary: fc.record({
      kind: fc.constant('attack' as const),
      attacker: who,
      target: who,
      weapon: fc.constantFrom(
        'sword',
        'bite',
        'axe',
        'bow',
        'dagger',
        'unarmed-strike',
      ),
      extra: fc.constantFrom(undefined, undefined, 'light', 'cleave'),
      knockOut: fc.boolean(),
      distance: fc.constantFrom(5, 10, 30, 100, 400),
      cover: fc.constantFrom(undefined, undefined, 'half', 'total'),
      cost: fc.option(cost),
      twoHands: fc.boolean(),
    }),
  },
  fc.record({
    kind: fc.constant('move' as const),
    id: who,
    feet: amount,
    difficult: fc.boolean(),
    movement: fc.constantFrom('walk', 'climb', 'fly', 'swim', 'burrow'),
  }),
  fc.record({
    kind: fc.constantFrom('jump' as const, 'fall' as const),
    id: who,
    feet: amount,
    flag: fc.boolean(),
  }),
  {
    weight: 3,
    arbitrary: fc.record({
      kind: fc.constantFrom(
        'mount' as const,
        'dismount' as const,
        'topple' as const,
        'push' as const,
      ),
      id: who,
      target: who,
      controlled: fc.boolean(),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant('revive' as const),
      id: who,
      amount,
    }),
  },
  fc.record({
    kind: fc.constantFrom('dash' as const, 'dodge' as const, 'spend' as const),
    id: who,
    cost,
  }),
  fc.record({ kind: fc.constant('standUp' as const), id: who }),
  fc.record({
    kind: fc.constantFrom('grapple' as const, 'shove' as const),
    attacker: who,
    target: who,
    distance: fc.constantFrom(5, 10),
    cost: fc.option(cost),
    effect: fc.constantFrom('prone' as const, 'push' as const),
  }),
  fc.record({
    kind: fc.constantFrom(
      'escape' as const,
      'help' as const,
      'firstAid' as const,
      'hide' as const,
      'search' as const,
      'disengage' as const,
      'interact' as const,
      'ready' as const,
      'trigger' as const,
      'leave' as const,
    ),
    id: who,
    target: who,
    cost,
  }),
  fc.record({
    kind: fc.constantFrom('hurt' as const, 'heal' as const),
    id: who,
    amount,
    critical: fc.boolean(),
  }),
  fc.record({ kind: fc.constant('temporary' as const), id: who, amount }),
  fc.record({
    kind: fc.constant('exhaust' as const),
    id: who,
    levels: fc.integer({ min: -1, max: 2 }),
  }),
  fc.record({
    kind: fc.constant('condition' as const),
    id: who,
    source: who,
    condition: fc.constantFrom(...CONDITIONS),
    rounds: fc.integer({ min: 0, max: 2 }),
    phase: fc.constantFrom('start' as const, 'end' as const),
  }),
  fc.record({
    kind: fc.constant('effect' as const),
    id: who,
    source: who,
    conditions: fc.subarray([...CONDITIONS], { maxLength: 2 }),
    seconds: fc.integer({ min: 1, max: 20 }),
    endsOn: fc.subarray(['attacks', 'deals-damage', 'takes-damage']),
    phase: fc.constantFrom('start' as const, 'end' as const),
    difficulty: fc.integer({ min: 5, max: 20 }),
  }),
  fc.record({ kind: fc.constant('use' as const), id: who }),
);
type Action = typeof action extends fc.Arbitrary<infer T> ? T : never;

const fight = fc.record({
  combatants: fighters,
  turns: fc.array(fc.array(action, { maxLength: 5 }), {
    minLength: 1,
    maxLength: ROUNDS,
  }),
  // Dice from a list of draws, for a failure to be replayed and shrunk.
  draws: fc.array(fc.integer({ min: 0, max: 999 }), {
    minLength: 1,
    maxLength: 60,
  }),
});

/** Uses every reaction, and rerolls every low die it can. */
const decide: Decide = (kind, question) => {
  if (kind === 'reaction') return true as never;
  if (!('dice' in question)) return null;
  const low = question.dice.findIndex(({ roll }) => roll < 8);
  return (low === -1 ? null : low) as never;
};

function rollerOf(draws: readonly number[]) {
  let index = 0;
  return randomRoller(() => draws[index++ % draws.length] / 1000);
}

type Context = IMiddlewareContext<CombatState, CombatRefusal>;

/** Does an action; its status, or `null` for a change that always works. */
async function act(combat: Combat, ctx: Context, made: Action) {
  const ids = Object.keys(ctx.value.combatants);
  const id = (rank: number) => ids[rank % ids.length];
  const change = (rank: number, fn: (combatant: Combatant) => Combatant) => {
    // The dead are out of reach of what the game does by itself.
    if (!ctx.value.combatants[id(rank)].dead) combat.change(ctx, id(rank), fn);
    return null;
  };

  switch (made.kind) {
    case 'attack': {
      const { attacker, target, ...request } = made;
      return combat.attack(ctx, {
        ...request,
        attacker: id(attacker),
        target: id(target),
      });
    }
    case 'move':
      return combat.move(ctx, id(made.id), made.feet, made);
    case 'jump':
      return combat.jump(ctx, id(made.id), {
        kind: 'long',
        feet: made.feet,
        running: made.flag,
        difficult: made.flag,
      });
    case 'fall':
      return combat.fall(ctx, id(made.id), made.feet, { liquid: made.flag });
    case 'mount': {
      // Nobody rides itself: that draw goes to whose turn it is, on someone
      // larger if there is any, to have some riders in every run.
      const rider = ctx.value.turn.current;
      if (made.id === made.target && rider) {
        const { combatants } = ctx.value;
        const steed = Object.values(combatants).find(
          ({ creature }) => sizeGap(creature, combatants[rider].creature) > 0,
        );
        if (steed) return combat.mount(ctx, rider, steed.creature.id, made);
      }
      return combat.mount(ctx, id(made.id), id(made.target), made);
    }
    case 'dismount':
      return combat.dismount(ctx, id(made.id));
    case 'topple':
      await combat.knockProne(ctx, id(made.id));
      return null;
    case 'push':
      await combat.push(ctx, id(made.id), id(made.target), 5);
      return null;
    case 'revive': {
      // One of the dead if there is any, to have some in every run.
      const dead = Object.values(ctx.value.combatants)
        .filter((combatant) => combatant.dead)
        .map(({ creature }) => creature.id);
      const target = dead[made.id % dead.length] ?? id(made.id);
      combat.change(ctx, target, (value) => revive(value, made.amount + 1));
      return null;
    }
    case 'dash':
    case 'dodge':
    case 'spend':
      return combat[made.kind](ctx, id(made.id), made.cost);
    case 'standUp':
      return combat.standUp(ctx, id(made.id));
    case 'grapple':
    case 'shove':
      return combat[made.kind](ctx, {
        ...made,
        attacker: id(made.attacker),
        target: id(made.target),
      });
    case 'escape':
    case 'hide':
      return combat[made.kind](ctx, id(made.id), { cost: made.cost });
    case 'firstAid':
      return combat.firstAid(ctx, id(made.id), id(made.target), made);
    case 'help':
      return combat.help(
        ctx,
        id(made.id),
        { target: id(made.target), allies: ids },
        made.cost,
      );
    case 'search':
      return combat.search(ctx, id(made.id), {
        skill: 'perception',
        target: id(made.target),
        cost: made.cost,
      });
    case 'disengage':
      return combat.disengage(ctx, id(made.id), made.cost);
    case 'interact':
      return combat.interact(ctx, id(made.id));
    case 'ready':
      return combat.ready(ctx, id(made.id), {
        trigger: 'anything',
        response: made.cost === 'action' ? 'action' : 'move',
      });
    case 'trigger':
      await combat.trigger(ctx, id(made.id));
      return null;
    case 'leave':
      await combat.leaveReach(ctx, id(made.id), [
        { attacker: id(made.target), weapon: 'bite' },
      ]);
      return null;
    case 'hurt': {
      const { hitPoints, deathSaves } = ctx.value.combatants[id(made.id)];
      // Enough to fall, for some of those who then make death saving throws.
      const falls = made.critical && deathSaves !== null;
      return combat.damage(ctx, {
        target: id(made.id),
        critical: made.critical,
        parts: [
          {
            dice: '1d6',
            type: 'fire',
            bonuses: [
              { label: 'Trap', value: falls ? hitPoints.current : made.amount },
            ],
          },
        ],
      });
    }
    case 'heal':
      return combat.heal(ctx, {
        target: id(made.id),
        bonuses: [{ label: 'Potion', value: made.amount }],
      });
    case 'temporary':
      return change(made.id, (value) => grantTemporary(value, made.amount));
    case 'exhaust':
      return change(made.id, (value) => exhaust(value, made.levels));
    case 'condition': {
      const { condition, phase, rounds } = made;
      const source = id(made.source);
      const until = { id: source, round: ctx.value.turn.round + rounds, phase };
      return change(made.id, (value) =>
        addCondition(value, { condition, source, until }),
      );
    }
    case 'effect': {
      const { conditions, seconds, endsOn, phase, difficulty } = made;
      if (!ctx.value.combatants[id(made.id)].dead) {
        combat.apply(ctx, id(made.id), {
          id: 'curse',
          source: id(made.source),
          until: { seconds },
          endsOn,
          conditions,
          save: { ability: 'wisdom', difficulty, phase },
        });
      }
      return null;
    }
    case 'use':
      return combat.use(ctx, id(made.id), 'breath');
  }
}

/** What holds between two actions, whatever happened. */
function checkState(state: CombatState): void {
  expect(Object.values(state.pending)).toEqual([null, null, null, null]);
  for (const [id, combatant] of Object.entries(state.combatants)) {
    const { hitPoints, deathSaves, dead, budget } = combatant;
    expect(hitPoints.current).toBeGreaterThanOrEqual(0);
    expect(hitPoints.current).toBeLessThanOrEqual(hitPoints.max);
    expect(hitPoints.temporary).toBeGreaterThanOrEqual(0);
    expect(freeHands(combatant)).toBeGreaterThanOrEqual(0);
    expect(budget.attacks).toBeGreaterThanOrEqual(0);
    expect(budget.attacks).toBeLessThan(combatant.attacksPerAction);
    expect(combatant.ammunition['bow']).toBeGreaterThanOrEqual(0);
    expect(resourceLeft(combatant.resources, 'breath')).toBeGreaterThanOrEqual(
      0,
    );
    for (const { until, source, data } of combatant.effects) {
      if (until) expect(until).toHaveProperty('round');
      // Who holds another is able to.
      if (data['hand'] === true) {
        const grappler = state.combatants[source as string];
        expect(grappler.dead || isIncapacitated(grappler)).toBe(false);
      }
    }

    if (combatant.riding) {
      const { mount, controlled } = combatant.riding;
      const steed = state.combatants[mount];
      expect(dead || steed.dead).toBe(false);
      expect(steed.riding).toBeNull();
      expect(hasCondition(combatant, 'unconscious')).toBe(false);
      expect(hasCondition(steed, 'unconscious')).toBe(false);
      // Right before its rider, on the same count.
      const { order } = state.turn;
      const rank = order.findIndex((other) => other.id === id);
      if (controlled) {
        expect(order[rank - 1]).toMatchObject({
          id: mount,
          initiative: order[rank].initiative,
        });
      }
    }

    // The dead, and only them, have left the turns.
    const place = state.turn.order.find((other) => other.id === id);
    expect(place?.left).toBe(dead);
    if (dead) expect(hitPoints.current).toBe(0);
    else {
      expect(combatant.exhaustion).toBeLessThan(6);
      expect(deathSaves?.failures ?? 0).toBeLessThan(3);
      if (hitPoints.current === 0) {
        expect(deathSaves).not.toBeNull();
        expect(hasCondition(combatant, 'unconscious')).toBe(true);
      }
    }
  }
}

const { play } = defineOrders(['play']);

function bless(ctx: IMiddlewareContext<CombatTest, CombatRefusal>): void {
  ctx.update((draft) => {
    draft.bonuses.push({ label: 'bless', value: 2 });
  });
}

/** Plays a fight to its end, checking every step; what happened in it. */
async function playFight({
  combatants,
  turns,
  draws,
}: typeof fight extends fc.Arbitrary<infer T> ? T : never) {
  const combat = new Combat(rollerOf(draws), { decide }).register({
    id: 'bless',
    onTest: { apply: bless },
  });
  const seen = {
    refused: 0,
    died: [] as string[],
    revived: [] as string[],
    rode: 0,
    states: [] as CombatState[],
  };
  let actions: Action[] = [];
  combat.turn.actions.use({
    source: 'game',
    order: play,
    middleware: async (ctx) => {
      for (const made of actions) {
        const before = ctx.value;
        const result = await act(combat, ctx, made);
        checkState(ctx.value);
        if (result?.status === 'failure') {
          seen.refused += 1;
          expect(ctx.value).toEqual(before);
        }
      }
      await ctx.next();
    },
  });

  let { state } = await combat.begin(combatants);
  seen.states.push(state);
  const inspired = Object.values(state.combatants).filter(
    ({ resources }) => 'heroic-inspiration' in resources,
  );
  for (actions of turns) {
    if (state.turn.current === null) break;
    const text = JSON.stringify(state);
    const result = await combat.turn.run(state);
    if (result.status === 'failure') throw new Error(result.reason.code);
    expect(JSON.stringify(state)).toBe(text);
    expect(replay(state, result.journal)).toEqual(result.value);
    checkState(result.value);

    const { events } = result.value;
    expect(events.at(-1)?.name).toBe('turn.ended');
    for (const event of events) {
      if (event.name === 'combat.died') seen.died.push(event.data.id);
      if (event.name === 'combat.revived') seen.revived.push(event.data.id);
    }
    // Saved, then loaded again: the fight goes on from plain data.
    state = JSON.parse(JSON.stringify({ ...result.value, events: [] }));
    expect(state).toEqual({ ...result.value, events: [] });
    seen.states.push(state);
    if (Object.values(state.combatants).some(({ riding }) => riding)) {
      seen.rode += 1;
    }
  }
  // Used at least once in the fight, and paid.
  const rerolled = inspired.filter(
    ({ creature: { id } }) =>
      resourceLeft(state.combatants[id].resources, 'heroic-inspiration') === 0,
  ).length;
  return { ...seen, rerolled, state };
}

describe('a whole fight, at random', () => {
  it('keeps the rules after every action, and undoes what it refuses', async () => {
    const total = {
      refused: 0,
      died: 0,
      revived: 0,
      rode: 0,
      dying: 0,
      rerolled: 0,
    };
    await fc.assert(
      fc.asyncProperty(fight, async (input) => {
        const { state, died, revived, rode, refused, rerolled, states } =
          await playFight(input);
        // Each death is told once, and so is each return.
        const dead = Object.values(state.combatants)
          .filter((combatant) => combatant.dead)
          .map((combatant) => combatant.creature.id);
        expect([...revived, ...dead].sort()).toEqual([...died].sort());

        total.refused += refused;
        total.rerolled += rerolled;
        total.died += died.length;
        total.revived += revived.length;
        total.rode += rode;
        total.dying += states.filter(({ combatants }) =>
          Object.values(combatants).some(
            ({ dead: gone, hitPoints }) => !gone && hitPoints.current === 0,
          ),
        ).length;
      }),
      { numRuns: 200 },
    );
    // The fights did reach what they are meant to check.
    expect(Math.min(...Object.values(total))).toBeGreaterThan(0);
  }, 60_000);

  it('gives the same fight from the same dice', async () => {
    await fc.assert(
      fc.asyncProperty(fight, async (input) => {
        const { states } = await playFight(input);
        expect((await playFight(input)).states).toEqual(states);
      }),
      { numRuns: 50 },
    );
  }, 60_000);
});
