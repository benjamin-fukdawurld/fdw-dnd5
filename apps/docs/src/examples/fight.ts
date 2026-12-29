import type { Creature } from '@fdw-dnd5/character';
import { Combat, createCombatant } from '@fdw-dnd5/combat';
import { createGear, type Weapon } from '@fdw-dnd5/equipment';
import { defineOrders } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';

const longsword: Weapon = {
  id: 'longsword',
  category: 'martial',
  ranged: false,
  damage: '1d8',
  damageType: 'slashing',
  properties: [],
};
const shortbow: Weapon = {
  id: 'shortbow',
  category: 'simple',
  ranged: true,
  damage: '1d6',
  damageType: 'piercing',
  properties: ['ammunition', 'two-handed'],
  range: { normal: 80, long: 320 },
};

const creature = (
  id: string,
  strength: number,
  dexterity: number,
): Creature => ({
  id,
  abilities: {
    strength,
    dexterity,
    constitution: 12,
    intelligence: 10,
    wisdom: 10,
    charisma: 10,
  },
  proficiencyBonus: 2,
  saves: [],
  skills: {},
});

const { play } = defineOrders(['play']);

export default async function run(log: (line: string) => void) {
  const doran = createCombatant({
    creature: creature('doran', 16, 12),
    gear: createGear({
      weapons: [longsword],
      training: { armor: [], weapons: ['simple', 'martial'] },
    }),
    hitPoints: 12,
    deathSaves: true,
    wielded: ['longsword'],
  });
  const goblin = createCombatant({
    creature: creature('goblin', 8, 14),
    gear: createGear({
      weapons: [shortbow],
      training: { armor: [], weapons: ['simple'] },
    }),
    hitPoints: 7,
    wielded: ['shortbow'],
    ammunition: { shortbow: 20 },
  });

  // Two initiatives, then the d20 and the damage of each attack.
  const combat = new Combat(loadedRoller([9, 15, 14, 4, 17, 6]));
  let distance = 30;

  // What each one does in its turn: here, the game decides for them.
  combat.turn.actions.use({
    label: 'Play',
    source: 'game',
    order: play,
    middleware: async (ctx) => {
      const attacker = ctx.value.turn.current;
      if (attacker === 'goblin') {
        await combat.attack(ctx, {
          attacker,
          target: 'doran',
          weapon: 'shortbow',
          distance,
        });
      } else {
        const sword = {
          attacker: 'doran',
          target: 'goblin',
          weapon: 'longsword',
        };
        const far = await combat.attack(ctx, { ...sword, distance });
        if (far.status === 'failure') log(`Refused: ${far.reason.code}`);

        // Nothing was spent: move closer, then try again.
        await combat.move(ctx, 'doran', 25);
        distance = 5;
        await combat.attack(ctx, { ...sword, distance });
      }
      await ctx.next();
    },
  });

  let { state } = await combat.begin([doran, goblin]);
  log(`First: ${state.turn.current}`);

  let result;
  do {
    result = await combat.turn.run(state);
    if (result.status === 'success') {
      for (const { name, data } of result.value.events) {
        log(`${name} ${JSON.stringify(data)}`);
      }
      state = { ...result.value, events: [] };
    }
  } while (result.status === 'success' && !state.combatants['goblin'].dead);
  log(`Doran: ${state.combatants['doran'].hitPoints.current} hit points`);
}
