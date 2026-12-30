import type { Creature } from '@fdw-dnd5/character';
import { Combat, coverBonus, createCombatant } from '@fdw-dnd5/combat';
import type { Decide } from '@fdw-dnd5/effects';
import { createGear } from '@fdw-dnd5/equipment';
import { ARMORS, SHIELDS } from '@fdw-dnd5/srd/armors';
import { WEAPONS, WEAPON_NAMES } from '@fdw-dnd5/srd/weapons';
import { defineOrders } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';

const creature = (id: string, more: Partial<Creature> = {}): Creature => ({
  id,
  abilities: {
    strength: 16,
    dexterity: 10,
    constitution: 12,
    intelligence: 10,
    wisdom: 10,
    charisma: 10,
  },
  proficiencyBonus: 2,
  saves: [],
  skills: {},
  ...more,
});

const { play } = defineOrders(['play']);

export default async function run(log: (line: string) => void) {
  const mira = createCombatant({
    creature: creature('mira'),
    gear: createGear({
      armor: ARMORS['chain-mail'],
      shield: SHIELDS.shield,
      weapons: [WEAPONS.lance],
      training: { armor: ['heavy', 'shield'], weapons: ['martial'] },
    }),
    hitPoints: 28,
    wielded: ['lance'],
  });
  const horse = createCombatant({
    creature: creature('horse', { size: 'large' }),
    hitPoints: 19,
    speed: 60,
  });
  const orc = createCombatant({ creature: creature('orc'), hitPoints: 30 });
  log(`${WEAPON_NAMES.lance.en}, ${WEAPON_NAMES.lance.fr}`);

  const decide: Decide = (kind, { creature, source }) => {
    log(`${creature}, use a ${kind} for ${source}? Yes`);
    return true as never;
  };
  const dice = [
    ...[15, 3, 10], // the initiatives: mira, horse, orc
    ...[12, 6], // the lance
    ...[4, 7], // the horse resists badly, then mira
    ...[14, 5, 4], // the dive, then the fall
  ];
  const combat = new Combat(loadedRoller(dice), { decide });

  combat.turn.actions.use({
    label: 'Play',
    source: 'game',
    order: play,
    middleware: async (ctx) => {
      if (ctx.value.turn.current === 'mira') {
        await combat.mount(ctx, 'mira', 'horse');
        log(ctx.value.turn.order.map(({ id }) => id).join(', '));
        // The horse moves on the turn of its rider.
        await combat.move(ctx, 'horse', 50);
        await combat.attack(ctx, {
          attacker: 'mira',
          target: 'orc',
          weapon: 'lance',
          distance: 10,
          cover: 'half', // behind the parapet
        });
        log(`The parapet: +${coverBonus('half').value}`);
      } else {
        await combat.move(ctx, 'orc', 5);
        await combat.shove(ctx, {
          attacker: 'orc',
          target: 'horse',
          distance: 5,
          effect: 'push',
        });
        // Then it jumps off the bridge, 20 feet above the river.
        await combat.fall(ctx, 'orc', 20, { liquid: true });
        combat.change(ctx, 'orc', (value) => ({ ...value, underwater: true }));
      }
      await ctx.next();
    },
  });

  let { state } = await combat.begin([mira, horse, orc]);
  for (let turn = 0; turn < 2; turn += 1) {
    const result = await combat.turn.run(state);
    if (result.status === 'success') {
      for (const { name, data } of result.value.events) {
        if (name !== 'turn.ended') log(`${name} ${JSON.stringify(data)}`);
      }
      state = { ...result.value, events: [] };
    }
  }
  log(`Mira rides: ${state.combatants['mira'].riding !== null}`);
}
