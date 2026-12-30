import type { Sheet } from '@fdw-dnd5/character';
import {
  Combat,
  combatantOf,
  type CombatRefusal,
  type CombatState,
  type Context,
  type Result,
} from '@fdw-dnd5/combat';
import type { Decide } from '@fdw-dnd5/effects';
import { defineOrders, replay } from '@fdw-kit/pipeline';
import { randomRoller } from '@fdw-tgk/dice';
import * as fc from 'fast-check';
import { ARMORS } from './armors.js';
import { FEATS } from './feats.js';
import { SPECIES } from './species.js';
import {
  TRAITS,
  adrenalineRush,
  breathe,
  cloudsJaunt,
  growLarge,
  mergeWithShadows,
  senseStone,
  spreadWings,
} from './traits.js';
import { WEAPONS } from './weapons.js';

/** Fights at random between those who have any of the traits. */

const IDS = ['ana', 'bo', 'cy'];
const { longsword, greatsword, shortsword, dagger, shortbow } = WEAPONS;

const fighters = fc
  .array(
    fc.record({
      traits: fc.subarray(Object.keys(TRAITS)),
      dragon: fc.constantFrom(
        ...Object.keys(SPECIES.dragonborn.choices[0].options),
      ),
      level: fc.integer({ min: 1, max: 20 }),
      hitPoints: fc.integer({ min: 5, max: 40 }),
      shaded: fc.boolean(),
      wielded: fc.constantFrom<string[]>(
        ['longsword'],
        ['greatsword'],
        ['shortsword', 'dagger'],
        ['shortbow'],
      ),
    }),
    { minLength: 2, maxLength: IDS.length },
  )
  .map((all) =>
    all.map(({ traits, dragon, level, ...input }, index) => {
      const isFeat = (id: string) => Object.hasOwn(FEATS, id);
      const sheet: Sheet = {
        id: IDS[index],
        abilities: {
          strength: 16,
          dexterity: 14,
          constitution: 12,
          intelligence: 10,
          wisdom: 10,
          charisma: 10,
        },
        proficiencyBonus: 2 + Math.floor((level - 1) / 4),
        saves: [],
        skills: {},
        classes: [{ name: 'fighter', hitDie: 10, level }],
        species: null,
        background: null,
        alignment: null,
        tools: [],
        languages: [],
        speed: 30,
        resistances: [],
        training: { armor: ['heavy'], weapons: ['simple', 'martial'] },
        feats: traits.filter(isFeat),
        features: [dragon, ...traits.filter((id) => !isFeat(id))],
        raised: { 'boon-of-irresistible-offense': ['strength'] },
        spellUses: {},
        items: {},
        money: 0,
      };
      return combatantOf(sheet, {
        ...input,
        traits: TRAITS,
        gear: {
          armor: ARMORS['chain-mail'],
          weapons: [longsword, greatsword, shortsword, dagger, shortbow],
        },
        ammunition: { arrow: 20 },
        attacksPerAction: 2,
      });
    }),
  );

const who = fc.nat({ max: IDS.length - 1 });
const action = fc.oneof(
  {
    weight: 6,
    arbitrary: fc.record({
      kind: fc.constantFrom('attack', 'punch', 'light', 'answer'),
      target: who,
    }),
  },
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constantFrom(
        ...['breathe', 'fly', 'stone', 'grow', 'jaunt', 'rush', 'merge'],
      ),
      target: who,
    }),
  },
  fc.record({
    kind: fc.constantFrom('hide', 'escape', 'hurt'),
    target: who,
  }),
);
type Action = { kind: string; target: number };

/** Uses all that is offered. */
const accept: Decide = (kind, question) =>
  (kind === 'choice' && 'options' in question
    ? question.options.slice(0, 1)
    : kind === 'reaction'
      ? true
      : null) as never;

function act(
  combat: Combat,
  ctx: Context<CombatState>,
  { kind, target: rank }: Action,
): Promise<Result<unknown>> {
  const { combatants, turn } = ctx.value;
  const id = turn.current as string;
  const ids = Object.keys(combatants);
  const others = ids.filter((other) => other !== id);
  const target = others[rank % others.length];
  const [weapon, second] = combatants[id].wielded;
  const strike = {
    attacker: id,
    target,
    distance: 5,
    weapon: weapon ?? 'unarmed-strike',
  };
  switch (kind) {
    case 'attack':
      return combat.attack(ctx, strike);
    case 'punch':
      return combat.attack(ctx, { ...strike, weapon: 'unarmed-strike' });
    case 'light':
      return combat.attack(ctx, {
        ...strike,
        weapon: second ?? 'unarmed-strike',
        extra: 'light',
      });
    case 'answer':
      return combat.attack(ctx, {
        attacker: target,
        target: id,
        distance: 5,
        weapon: 'unarmed-strike',
        cost: 'reaction',
      });
    case 'breathe':
      return breathe(
        combat,
        ctx,
        id,
        others.map((other) => ({ id: other })),
      );
    case 'fly':
      return spreadWings(combat, ctx, id);
    case 'stone':
      return senseStone(combat, ctx, id);
    case 'grow':
      return growLarge(combat, ctx, id);
    case 'jaunt':
      return cloudsJaunt(combat, ctx, id);
    case 'rush':
      return adrenalineRush(combat, ctx, id);
    case 'merge':
      return combatants[id].effects.some(
        (effect) => effect.id === 'boon-of-the-night-spirit',
      )
        ? mergeWithShadows(combat, ctx, id)
        : combat.dodge(ctx, id);
    case 'hide':
      return combat.hide(ctx, id);
    case 'escape':
      return combat.escape(ctx, id);
    default:
      return combat.damage(ctx, {
        target,
        attacker: id,
        parts: [{ dice: '4d6', type: 'fire' }],
      });
  }
}

const { play } = defineOrders(['play']);

describe('a fight between those who have the traits, at random', () => {
  it('spends what it uses, and undoes what it refuses', async () => {
    const used = new Set<string>();
    let refused = 0;
    await fc.assert(
      fc.asyncProperty(
        fighters,
        fc.array(fc.array(action, { maxLength: 5 }), {
          minLength: 1,
          maxLength: 10,
        }),
        fc.array(fc.nat({ max: 999 }), { minLength: 5, maxLength: 60 }),
        async (combatants, turns, draws) => {
          let index = 0;
          const roller = randomRoller(
            () => draws[index++ % draws.length] / 1000,
          );
          const combat = new Combat(roller, { decide: accept, traits: TRAITS });
          let actions: Action[] = [];
          combat.turn.actions.use({
            source: 'game',
            order: play,
            middleware: async (ctx) => {
              for (const made of actions) {
                const before = ctx.value;
                const run = await act(combat, ctx, made);
                expect(Object.values(ctx.value.pending)).toEqual(
                  Array(5).fill(null),
                );
                if (run.status === 'failure') {
                  refused += 1;
                  expect(ctx.value).toEqual(before);
                }
              }
              await ctx.next();
            },
          });
          let { state } = await combat.begin(combatants);
          for (actions of turns) {
            if (state.turn.current === null) break;
            const run = await combat.turn.run(state);
            if (run.status === 'failure') {
              throw new Error((run.reason as CombatRefusal).code);
            }
            expect(replay(state, run.journal)).toEqual(run.value);
            // Saved, then loaded again.
            state = JSON.parse(JSON.stringify({ ...run.value, events: [] }));
            expect(state).toEqual({ ...run.value, events: [] });
            for (const combatant of Object.values(state.combatants)) {
              const { resources, effects, hitPoints } = combatant;
              for (const [id, { current }] of Object.entries(resources)) {
                expect(current).toBeGreaterThanOrEqual(0);
                if (current < resources[id].max) used.add(id);
              }
              expect(hitPoints.current).toBeLessThanOrEqual(hitPoints.max);
              // What a creature is does not go away.
              const names = effects.map(({ id }) => id);
              for (const { id } of combatants.find(
                ({ creature }) => creature.id === combatant.creature.id,
              )?.effects ?? []) {
                expect(names).toContain(id);
              }
            }
          }
        },
      ),
      { numRuns: 200 },
    );
    expect(refused).toBeGreaterThan(0);
    // Everything that is counted was used at least once.
    const counted = Object.entries(TRAITS)
      .filter(([, { resource }]) => resource)
      .map(([id]) => id);
    expect(counted.filter((id) => !used.has(id))).toEqual([]);
  }, 60_000);
});
