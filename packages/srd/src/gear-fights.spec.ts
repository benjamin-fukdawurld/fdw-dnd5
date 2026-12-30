import type { Creature } from '@fdw-dnd5/character';
import {
  Combat,
  HIT_DICE,
  afterFight,
  breatheAgain,
  coat,
  createCombatant,
  endDay,
  expose,
  extinguish,
  hitDice,
  hitDiceLeft,
  ignite,
  longRest,
  poisonTraits,
  shakeAwake,
  shortRest,
  stopBreathing,
  type CombatRefusal,
  type CombatState,
  type Combatant,
  type Context,
  type Result,
} from '@fdw-dnd5/combat';
import type { ChoiceQuestion } from '@fdw-dnd5/effects';
import { createGear } from '@fdw-dnd5/equipment';
import { defineOrders, replay } from '@fdw-kit/pipeline';
import { randomRoller } from '@fdw-tgk/dice';
import * as fc from 'fast-check';
import {
  CONTAGIONS,
  applyOintment,
  contract,
  infect,
  recuperate,
  type ContagionId,
} from './contagions.js';
import {
  GEAR,
  HEALERS_KIT,
  TORCH,
  bind,
  crossSpill,
  drinkAntitoxin,
  drinkPotion,
  escapeBond,
  healersKits,
  springTrap,
  throwFlask,
  throwNet,
  useHealersKit,
} from './gear.js';
import { POISONS } from './poisons.js';
import { WEAPONS } from './weapons.js';

/** Fights at random with the gear, the poisons, the hazards and the diseases. */

const IDS = ['ana', 'bo', 'cy'];
const { dagger, shortbow } = WEAPONS;

const fighter = (
  id: string,
  { type, ...input }: { type: Creature['type']; hitPoints: number },
): Combatant =>
  createCombatant({
    creature: {
      id,
      type,
      abilities: {
        strength: 14,
        dexterity: 14,
        constitution: 12,
        intelligence: 10,
        wisdom: 10,
        charisma: 10,
      },
      proficiencyBonus: 2,
      saves: [],
      skills: {},
    },
    gear: createGear({
      weapons: [TORCH, dagger, shortbow],
      training: { armor: [], weapons: ['simple'] },
    }),
    deathSaves: true,
    wielded: ['dagger'],
    ammunition: { arrow: 9 },
    attacksPerAction: 2,
    resources: { [HEALERS_KIT]: healersKits(), ...hitDice({ 8: 3 }) },
    ...input,
  });

const fighters = fc
  .array(
    fc.record({
      type: fc.constantFrom('humanoid' as const, 'undead' as const),
      hitPoints: fc.integer({ min: 5, max: 50 }),
    }),
    { minLength: 2, maxLength: IDS.length },
  )
  .map((all) => all.map((input, index) => fighter(IDS[index], input)));

interface Scene {
  combat: Combat;
  ctx: Context<CombatState>;
  id: string;
  other: string;
}
type Act = (scene: Scene) => Promise<Result<unknown>>;

const done = async (
  { combat, ctx }: Scene,
  fn: (child: Context<CombatState>) => void,
) => combat.action(ctx, 'Done', async (child) => fn(child));

const ACTS: Record<string, Act> = {
  drink: ({ combat, ctx, id }) => drinkPotion(combat, ctx, id),
  antitoxin: ({ combat, ctx, id }) => drinkAntitoxin(combat, ctx, id),
  stabilize: ({ combat, ctx, id, other }) =>
    useHealersKit(combat, ctx, id, other),
  ...Object.fromEntries(
    (['acid', 'alchemists-fire', 'holy-water', 'oil'] as const).map(
      (flask): [string, Act] => [
        flask,
        ({ combat, ctx, id, other }) =>
          throwFlask(combat, ctx, id, other, flask),
      ],
    ),
  ),
  net: ({ combat, ctx, id, other }) => throwNet(combat, ctx, id, other),
  ...Object.fromEntries(
    (['rope', 'chain', 'manacles'] as const).map((bond): [string, Act] => [
      bond,
      ({ combat, ctx, id, other }) => bind(combat, ctx, id, other, bond),
    ]),
  ),
  escape: ({ combat, ctx, id }) => escapeBond(combat, ctx, id),
  trap: ({ combat, ctx, id }) => springTrap(combat, ctx, id),
  ...Object.fromEntries(
    (['ball-bearings', 'burning-oil', 'caltrops'] as const).map(
      (spill): [string, Act] => [
        spill,
        ({ combat, ctx, id }) => crossSpill(combat, ctx, id, spill),
      ],
    ),
  ),
  ...Object.fromEntries(
    Object.values(POISONS).flatMap((poison): [string, Act][] => [
      ...(poison.difficulty === null
        ? []
        : [
            [
              poison.id,
              ({ combat, ctx, id, other }) =>
                expose(combat, ctx, other, poison, { by: id }),
            ] as [string, Act],
          ]),
      ...(poison.kind === 'injury'
        ? [
            [
              `coat:${poison.id}`,
              ({ combat, ctx, id }) => coat(combat, ctx, id, 'dagger', poison),
            ] as [string, Act],
          ]
        : []),
    ]),
  ),
  shake: ({ combat, ctx, id, other }) => shakeAwake(combat, ctx, id, other),
  fire: (scene) =>
    done(scene, (ctx) => {
      ignite(scene.combat, ctx, scene.other);
    }),
  roll: ({ combat, ctx, id }) => extinguish(combat, ctx, id),
  drown: (scene) =>
    done(scene, (ctx) => {
      stopBreathing(scene.combat, ctx, scene.other, { choking: true });
    }),
  breathe: (scene) =>
    done(scene, (ctx) => {
      breatheAgain(scene.combat, ctx, scene.id);
    }),
  dawn: ({ combat, ctx, id }) => combat.happen(ctx, id, 'dawn'),
  midnight: ({ combat, ctx, id }) => combat.happen(ctx, id, 'midnight'),
  rest: ({ combat, ctx, id }) => combat.happen(ctx, id, 'long-rest'),
  hunger: ({ combat, ctx, id }) =>
    endDay(combat, ctx, id, { food: 0.1, water: 0.6 }),
  ...Object.fromEntries(
    (
      Object.keys({ ...CONTAGIONS, 'sight-rot': null }) as ContagionId[]
    ).flatMap((contagion): [string, Act][] => [
      [contagion, ({ combat, ctx, id }) => infect(combat, ctx, id, contagion)],
      [
        `near:${contagion}`,
        ({ combat, ctx, id, other }) =>
          contract(combat, ctx, id, contagion, { carrier: other }),
      ],
    ]),
  ),
  ointment: ({ combat, ctx, id }) => applyOintment(combat, ctx, id),
  recuperate: ({ combat, ctx, id }) => recuperate(combat, ctx, id),
};

const strike: Act = ({ combat, ctx, id, other }) =>
  combat.attack(ctx, {
    attacker: id,
    target: other,
    weapon: 'dagger',
    distance: 5,
  });
const action = fc.record({
  act: fc.oneof(
    { weight: 1, arbitrary: fc.constant('strike') },
    { weight: 5, arbitrary: fc.constantFrom(...Object.keys(ACTS)) },
  ),
  other: fc.nat({ max: IDS.length - 1 }),
});

function check({ effects, exhaustion, hitPoints, dead }: Combatant) {
  expect(exhaustion).toBeGreaterThanOrEqual(0);
  expect(exhaustion).toBeLessThanOrEqual(6);
  expect(hitPoints.current).toBeGreaterThanOrEqual(0);
  expect(hitPoints.current).toBeLessThanOrEqual(hitPoints.max);
  if (exhaustion === 6) expect(dead).toBe(true);
  // What keeps a creature exhausted has exhausted it.
  const kept = effects.reduce(
    (sum, { modifiers }) => sum + (modifiers.exhaustion ?? 0),
    0,
  );
  if (!dead) expect(kept).toBeLessThanOrEqual(exhaustion);
}

const { play } = defineOrders(['play']);

it('a fight with the gear, at random, follows the rules', async () => {
  const succeeded = new Set<string>();
  let refused = 0;
  await fc.assert(
    fc.asyncProperty(
      fighters,
      fc.array(fc.array(action, { maxLength: 6 }), {
        minLength: 1,
        maxLength: 12,
      }),
      fc.array(fc.nat({ max: 999 }), { minLength: 5, maxLength: 60 }),
      async (combatants, turns, draws) => {
        let index = 0;
        const roller = randomRoller(() => draws[index++ % draws.length] / 1000);
        const combat = new Combat(roller, {
          traits: { ...GEAR, ...CONTAGIONS, ...poisonTraits(POISONS) },
          // Spends every hit die that it may.
          decide: (kind, question) =>
            kind === 'choice' && question.source === HIT_DICE
              ? ([(question as ChoiceQuestion).options[0]] as never)
              : null,
        });
        let left: (typeof turns)[number] = [];
        combat.turn.actions.use({
          source: 'game',
          order: play,
          middleware: async (ctx) => {
            for (const { act, other: rank } of left) {
              const before = ctx.value;
              const id = before.turn.current as string;
              const others = Object.keys(before.combatants).filter(
                (one) => one !== id,
              );
              const other = others[rank % others.length];
              const run = await (ACTS[act] ?? strike)({
                combat,
                ctx,
                id,
                other,
              });
              if (run.status === 'success') succeeded.add(act);
              else {
                refused += 1;
                expect(ctx.value).toEqual(before);
              }
              Object.values(ctx.value.combatants).forEach(check);
            }
            await ctx.next();
          },
        });
        let { state } = await combat.begin(combatants);
        for (left of turns) {
          if (state.turn.current === null) break;
          const run = await combat.turn.run(state);
          if (run.status === 'failure') {
            throw new Error((run.reason as CombatRefusal).code);
          }
          expect(replay(state, run.journal)).toEqual(run.value);
          // Saved, then loaded again.
          state = JSON.parse(JSON.stringify({ ...run.value, events: [] }));
          expect(state).toEqual({ ...run.value, events: [] });
          Object.values(state.combatants).forEach(check);
        }
        // Nothing is lost between a fight and what comes after.
        const after = afterFight(state);
        const rest = await combat.outside(after, async () => undefined);
        expect(rest).toMatchObject({ value: { combatants: after } });
        // Then everyone rests, sometimes interrupted.
        for (const { creature } of after) {
          const { id } = creature;
          const run = await combat.outside(after, async (ctx) => {
            const before = ctx.value.combatants[id];
            const interruptedAfter = draws[0] % 9;
            const rests = [
              await shortRest(combat, ctx, id),
              await longRest(
                combat,
                ctx,
                id,
                interruptedAfter < 8 ? { interruptedAfter } : {},
              ),
              await longRest(combat, ctx, id),
            ];
            const rested = ctx.value.combatants[id];
            check(rested);
            const able = !before.dead && before.hitPoints.current > 0;
            expect(rests[0].status).toBe(able ? 'success' : 'failure');
            if (!able) expect(rested).toEqual(before);
            else if (!rested.dead) {
              expect(rested.hitPoints.current).toBeGreaterThanOrEqual(
                before.hitPoints.current,
              );
              expect(rested.exhaustion).toBeLessThanOrEqual(before.exhaustion);
              expect(hitDiceLeft(rested.resources)).toMatchObject([
                { faces: 8, left: 3 },
              ]);
            }
          });
          expect(run.status).toBe('success');
        }
      },
    ),
    { numRuns: 300 },
  );
  expect(refused).toBeGreaterThan(0);
  expect(succeeded.size).toBeGreaterThan(Object.keys(ACTS).length / 2);
}, 60_000);
