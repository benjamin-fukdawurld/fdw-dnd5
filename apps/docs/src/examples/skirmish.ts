import type { Creature } from '@fdw-dnd5/character';
import { Combat, createCombatant } from '@fdw-dnd5/combat';
import type { Decide } from '@fdw-dnd5/effects';
import { createGear, type Weapon } from '@fdw-dnd5/equipment';
import { defineOrders } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';

const light = (id: string, mastery: Weapon['mastery']): Weapon => ({
  id,
  category: 'martial',
  ranged: false,
  damage: '1d6',
  damageType: 'piercing',
  properties: ['finesse', 'light'],
  mastery,
});

const creature = (id: string, dexterity: number): Creature => ({
  id,
  abilities: {
    strength: 10,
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
  const mira = createCombatant({
    creature: creature('mira', 16),
    gear: createGear({
      weapons: [light('shortsword', 'vex'), light('scimitar', 'nick')],
      training: {
        armor: [],
        weapons: ['martial'],
        // Without this, a mastery does nothing.
        masteries: ['shortsword', 'scimitar'],
      },
    }),
    hitPoints: 20,
    wielded: ['shortsword', 'scimitar'],
  });
  const orc = createCombatant({ creature: creature('orc', 12), hitPoints: 15 });

  // The player: uses every reaction.
  const decide: Decide = (kind, { creature, source }) => {
    log(`${creature}, use a ${kind} for ${source}? Yes`);
    return true as never;
  };

  const dice = [
    ...[15, 5], // the initiatives
    ...[12, 4], // the shortsword
    ...[5, 14, 3], // the scimitar, with advantage
    ...[13, 4], // the opportunity attack
  ];
  const combat = new Combat(loadedRoller(dice), { decide });

  combat.turn.actions.use({
    label: 'Play',
    source: 'game',
    order: play,
    middleware: async (ctx) => {
      const strike = { attacker: 'mira', target: 'orc', distance: 5 };
      if (ctx.value.turn.current === 'mira') {
        await combat.attack(ctx, { ...strike, weapon: 'shortsword' });
        // Allowed by the first attack, since both weapons are light.
        const second = await combat.attack(ctx, {
          ...strike,
          weapon: 'scimitar',
          extra: 'light',
        });
        if (second.status === 'success' && second.value.test) {
          const { test, damage } = second.value;
          log(`advantage: ${test.advantage}, [${test.rolls}]`);
          log(`${damage?.result?.total} damage, without the dexterity`);
        }
        const { bonusAction } = ctx.value.combatants['mira'].budget;
        log(`Bonus action left: ${bonusAction}`);
      } else {
        // The orc runs. The game knows whose reach it is about to leave.
        await combat.leaveReach(ctx, 'orc', [
          { attacker: 'mira', weapon: 'shortsword', knockOut: true },
        ]);
        const run = await combat.move(ctx, 'orc', 30);
        if (run.status === 'failure') log(`The orc: ${run.reason.code}`);
      }
      await ctx.next();
    },
  });

  let { state } = await combat.begin([mira, orc]);
  for (let turn = 0; turn < 2; turn += 1) {
    const result = await combat.turn.run(state);
    if (result.status === 'success') {
      for (const { name, data } of result.value.events) {
        if (name !== 'turn.ended') log(`${name} ${JSON.stringify(data)}`);
      }
      state = { ...result.value, events: [] };
    }
  }
  log(`The orc: ${state.combatants['orc'].hitPoints.current} hit point`);
}
