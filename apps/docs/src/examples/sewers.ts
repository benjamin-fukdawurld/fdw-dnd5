import {
  Combat,
  coat,
  createCombatant,
  currentSpeed,
  endDay,
  exhaust,
  extinguish,
  poisonTraits,
  type CombatState,
  type Combatant,
  type Context,
} from '@fdw-dnd5/combat';
import { createGear } from '@fdw-dnd5/equipment';
import { CONTAGIONS, contract } from '@fdw-dnd5/srd/contagions';
import { GEAR, drinkPotion, throwFlask } from '@fdw-dnd5/srd/gear';
import { POISONS } from '@fdw-dnd5/srd/poisons';
import { WEAPONS } from '@fdw-dnd5/srd/weapons';
import { defineOrders } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';

function creature(id: string, hitPoints: number): Combatant {
  return createCombatant({
    creature: {
      id,
      abilities: {
        strength: 12,
        dexterity: 16,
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
      weapons: [WEAPONS.dagger],
      training: { armor: [], weapons: ['simple'] },
    }),
    hitPoints,
    deathSaves: true,
    attacksPerAction: 2,
    wielded: ['dagger'],
  });
}

const { play } = defineOrders(['play']);

export default async function run(log: (line: string) => void) {
  const roller = loadedRoller([
    ...[18, 7], // the initiatives
    ...[4, 3], // the thug does not dodge the flask: 3 fire damage
    ...[15, 2], // the dagger hits
    ...[6, 4, 2, 5], // the venom: a failed save, 11 damage
    2, // the fire, at the start of the turn of the thug
    ...[5, 3], // out of the fight, the filth: a failed save, for 3 days
    ...[2, 3], // the potion
    ...[4, 18], // the plague, once it shows
  ]);
  // What acts by itself: the gear, the poisons and the contagions.
  const combat = new Combat(roller, {
    traits: { ...GEAR, ...CONTAGIONS, ...poisonTraits(POISONS) },
  });

  const mira = async (ctx: Context<CombatState>) => {
    await coat(combat, ctx, 'mira', 'dagger', POISONS['serpent-venom']);
    await throwFlask(combat, ctx, 'mira', 'thug', 'alchemists-fire');
    await combat.attack(ctx, {
      attacker: 'mira',
      target: 'thug',
      weapon: 'dagger',
      distance: 5,
    });
  };
  const thug = async (ctx: Context<CombatState>) => {
    await extinguish(combat, ctx, 'thug');
  };
  combat.turn.actions.use({
    label: 'Play',
    source: 'game',
    order: play,
    middleware: async (ctx) => {
      await (ctx.value.turn.current === 'mira' ? mira(ctx) : thug(ctx));
      await ctx.next();
    },
  });

  const show = ({ creature: { id }, hitPoints, effects }: Combatant) => {
    const names = effects.map((effect) => effect.id).join(', ');
    log(`${id}: ${hitPoints.current} HP, ${names}`);
  };
  let { state } = await combat.begin([
    creature('mira', 20),
    creature('thug', 30),
  ]);
  for (let turn = 0; turn < 2; turn += 1) {
    const result = await combat.turn.run(state);
    if (result.status === 'success') state = { ...result.value, events: [] };
    show(state.combatants['thug']);
  }

  // The fight is over: no more turns, nothing to pay.
  const { mira: hero } = state.combatants;
  const hurt = { ...hero, hitPoints: { ...hero.hitPoints, current: 9 } };
  await combat.outside([hurt], async (ctx) => {
    const seen = () => ctx.value.combatants['mira'];
    await contract(combat, ctx, 'mira', 'sewer-plague');
    await drinkPotion(combat, ctx, 'mira');
    show(seen());
    for (let day = 1; day <= 5; day += 1) {
      // On the second day, the waterskin is empty.
      const water = day === 2 ? 0 : 1;
      await combat.happen(ctx, 'mira', 'dawn');
      await endDay(combat, ctx, 'mira', { food: 1, water });
      log(`Day ${day}: exhaustion ${seen().exhaustion}`);
    }
    const tired = seen();
    const better = exhaust(tired, -1);
    show(tired);
    log(`${currentSpeed(tired)} feet, then ${currentSpeed(better)}`);
  });
}
