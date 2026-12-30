import { savingThrow, type Creature } from '@fdw-dnd5/character';
import { Combat, combatTest, createCombatant } from '@fdw-dnd5/combat';
import type { Decide } from '@fdw-dnd5/effects';
import { createGear } from '@fdw-dnd5/equipment';
import {
  Space,
  aim,
  coverSituation,
  createBattlefield,
  creaturesIn,
  findRoute,
  viewOf,
  type SpaceState,
  type Terrain,
} from '@fdw-dnd5/space';
import { WEAPONS } from '@fdw-dnd5/srd/weapons';
import { defineOrders } from '@fdw-kit/pipeline';
import { loadedRoller, rollDice } from '@fdw-tgk/dice';
import { parseGrid } from '@fdw-tgk/grid';

const { grid, marks } = parseGrid<Terrain>(
  `
    ##########
    #....#...#
    #.m..#..a#
    #.o..~...#
    #....#..b#
    ##########
  `,
  { '#': { solid: true }, '~': { difficult: true } },
);
const at = (mark: string) => marks[mark][0];

const creature = (id: string, more: Partial<Creature> = {}): Creature => ({
  id,
  abilities: {
    strength: 14,
    dexterity: 14,
    constitution: 12,
    intelligence: 10,
    wisdom: 10,
    charisma: 16,
  },
  proficiencyBonus: 2,
  saves: [],
  skills: {},
  ...more,
});
const gear = createGear({
  weapons: [WEAPONS.scimitar],
  training: { armor: [], weapons: ['martial'] },
});

const { play } = defineOrders(['play']);

export default async function run(log: (line: string) => void) {
  const fighters = [
    createCombatant({ creature: creature('mira'), hitPoints: 20 }),
    ...['orc', 'archer', 'brute'].map((id) =>
      createCombatant({
        creature: creature(id, { senses: { darkvision: 60 } }),
        gear,
        hitPoints: 15,
        wielded: ['scimitar'],
      }),
    ),
  ];
  // Only a torch in the hand of Mira lights the crypt.
  const battlefield = createBattlefield({
    grid,
    ambient: 'dark',
    lights: { torch: { at: 'mira', bright: 20, dim: 20 } },
    tokens: {
      mira: { ...at('m'), side: 'heroes' },
      orc: { ...at('o'), side: 'crypt' },
      archer: { ...at('a'), side: 'crypt' },
      brute: { ...at('b'), side: 'crypt' },
    },
  });

  const decide: Decide = (_, { creature: who, source }) => {
    log(`${who}: ${source}`);
    return true as never;
  };
  const roller = loadedRoller([
    ...[18, 12, 9, 5], // the initiatives
    ...[4], // the scimitar of the orc misses
    ...[5, 4, 6], // the burning hands
    ...[9, 12], // the saving throws
  ]);
  const combat = new Combat<SpaceState>(roller, { decide });
  const space = new Space(combat);

  combat.turn.actions.use({
    label: 'Play',
    source: 'game',
    order: play,
    middleware: async (ctx) => {
      log(`The archer in sight: ${viewOf(ctx.value, 'mira', 'archer')}`);
      const route = findRoute(ctx.value, 'mira', { x: 5, y: 3 });
      log(`To the doorway: ${route?.feet} feet`);
      const moved = await space.move(ctx, 'mira', route?.path ?? []);
      log(`${moved.path.length} squares, ${moved.attacks.length} attack`);
      log(`The archer in sight: ${viewOf(ctx.value, 'mira', 'archer')}`);

      // Burning Hands: a cone of 15 feet, a dexterity save for half.
      await combat.spend(ctx, 'mira', 'action');
      const { rolls } = rollDice('3d6', roller);
      const cone = {
        shape: 'cone' as const,
        length: 15,
        ...aim(ctx.value, 'mira', { x: 9, y: 3.5 }),
      };
      for (const { id, cover } of creaturesIn(ctx.value, cone)) {
        const target = ctx.value.combatants[id];
        const save = await combat.test(
          ctx,
          combatTest(
            target,
            savingThrow(target.creature, 'dexterity', {
              ...coverSituation(cover),
              difficulty: 13,
            }),
          ),
        );
        const saved =
          save.status === 'success' && save.value.result?.success === true;
        await combat.damage(ctx, {
          target: id,
          attacker: 'mira',
          parts: [{ dice: '3d6', type: 'fire', rolls }],
          halved: saved ? ['save'] : [],
        });
        const { current } = ctx.value.combatants[id].hitPoints;
        log(`${id}, ${saved ? 'saved' : 'burned'}: ${current} hit points`);
      }
      await ctx.next();
    },
  });

  const { state } = await space.begin(fighters, battlefield);
  const result = await combat.turn.run(state);
  if (result.status === 'success') {
    const { x, y } = result.value.space.tokens['mira'];
    log(`Mira ends in (${x}, ${y})`);
  }
}
