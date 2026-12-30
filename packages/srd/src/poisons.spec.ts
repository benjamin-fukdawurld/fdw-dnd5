import type { Creature } from '@fdw-dnd5/character';
import {
  Combat,
  createCombatant,
  currentSpeed,
  expose,
  poisonTraits,
  type Combatant,
} from '@fdw-dnd5/combat';
import { conditionsOf } from '@fdw-dnd5/effects';
import { loadedRoller, parseDice } from '@fdw-tgk/dice';
import { ITEMS, ITEM_NAMES } from './items.js';
import { POISONS, POISON_NAMES, type PoisonId } from './poisons.js';

/** The catalog of poisons, each one given to who fails its saving throw. */

const creature: Creature = {
  id: 'ana',
  abilities: {
    strength: 10,
    dexterity: 10,
    constitution: 10,
    intelligence: 10,
    wisdom: 10,
    charisma: 10,
  },
  proficiencyBonus: 2,
  saves: [],
  skills: {},
};
const ana = createCombatant({ creature, hitPoints: 100 });

async function drink(id: PoisonId, rolls: number[]): Promise<Combatant> {
  const combat = new Combat(loadedRoller([...rolls, ...Array(20).fill(1)]), {
    traits: poisonTraits(POISONS),
  });
  const run = await combat.outside([ana], (ctx) =>
    expose(combat, ctx, 'ana', POISONS[id]),
  );
  if (run.status === 'failure') throw new Error(run.reason.code);
  return run.value.combatants[0];
}

const ids = Object.keys(POISONS) as PoisonId[];

it('has the 14 poisons of the SRD, and the basic one', () => {
  expect(ids).toHaveLength(15);
  const count = (kind: string) =>
    ids.filter((id) => POISONS[id].kind === kind).length;
  expect(['contact', 'ingested', 'inhaled', 'injury'].map(count)).toEqual([
    2, 5, 3, 5,
  ]);
});

it.each(ids)('%s is coherent, and can be bought', (id) => {
  const { cost, damage, relapse, difficulty } = POISONS[id];
  expect(ITEMS[id]).toMatchObject({ cost, weight: 0 });
  expect(ITEM_NAMES[id]).toEqual(POISON_NAMES[id]);
  for (const dice of [damage, relapse?.damage]) {
    if (dice) expect(parseDice(dice).count).toBeGreaterThan(0);
  }
  if (difficulty !== null) expect(difficulty).toBeGreaterThanOrEqual(10);
});

it.each([
  ['assassins-blood', ['poisoned'], 86_400],
  ['crawler-mucus', ['poisoned', 'paralyzed'], 60],
  ['essence-of-ether', ['poisoned', 'unconscious', 'prone'], 28_800],
  ['malice', ['poisoned', 'blinded'], 3600],
  ['oil-of-taggit', ['poisoned', 'unconscious', 'prone'], 86_400],
  ['pale-tincture', ['poisoned'], null],
  ['spiders-sting', ['poisoned', 'unconscious', 'prone'], 3600],
  ['torpor', ['poisoned'], 14_400],
  ['truth-serum', ['poisoned'], 3600],
] as const)('%s leaves %j', async (id, conditions, seconds) => {
  const { effects, ...rest } = await drink(id, [1]);
  expect(conditionsOf({ effects }).map(({ condition }) => condition)).toEqual(
    conditions,
  );
  const [{ until }] = effects;
  expect(until).toEqual(seconds === null ? null : { seconds });
  if (id === 'torpor') expect(currentSpeed({ effects, ...rest })).toBe(15);
});

it.each([
  ['purple-worm-poison', 10],
  ['serpent-venom', 3],
  ['wyvern-poison', 7],
] as const)('%s only hurts, %i dice', async (id, dice) => {
  const failed = await drink(id, [1, ...Array(dice).fill(4)]);
  expect(failed).toMatchObject({
    effects: [],
    hitPoints: { current: 100 - 4 * dice },
  });
});
