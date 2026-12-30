import type { Creature } from '@fdw-dnd5/character';
import {
  Combat,
  createCombatant,
  type EffectDefinition,
} from '@fdw-dnd5/combat';
import {
  conditionsOf,
  createEffect,
  inspire,
  lasting,
  type Decide,
} from '@fdw-dnd5/effects';
import { createGear } from '@fdw-dnd5/equipment';
import { defineOrders } from '@fdw-kit/pipeline';
import { loadedRoller, rollDice } from '@fdw-tgk/dice';

const creature = (id: string): Creature => ({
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
});
const gear = createGear({
  weapons: [
    {
      id: 'mace',
      category: 'simple',
      ranged: false,
      damage: '1d6',
      damageType: 'bludgeoning',
      properties: [],
    },
  ],
  training: { armor: [], weapons: ['simple'] },
});

// The behavior, written once. The state only holds the name "bless".
const bless: EffectDefinition = {
  id: 'bless',
  onTest: {
    apply: (ctx, _effect, { roller }) => {
      if (ctx.value.kind === 'check') return;
      const { total } = rollDice('1d4', roller);
      ctx.update((test) => {
        test.bonuses.push({ label: 'bless', value: total });
      });
    },
  },
};

const { play } = defineOrders(['play']);

export default async function run(log: (line: string) => void) {
  // The player: rerolls the first die that is under 8.
  const decide: Decide = (_kind, question) => {
    const dice = 'dice' in question ? question.dice : [];
    const low = dice.findIndex(({ roll }) => roll < 8);
    if (low === -1) return null;
    log(`${question.creature} rerolls a ${dice[low].roll}`);
    return low as never;
  };

  const doran = createCombatant({
    creature: creature('doran'),
    gear,
    hitPoints: 20,
    wielded: ['mace'],
    resources: inspire({}),
    // Cast before the fight: counted in turns from there.
    effects: [
      createEffect({
        id: 'bless',
        source: 'mira',
        until: lasting({ amount: 1, unit: 'minute' }),
      }),
    ],
  });
  const orc = createCombatant({ creature: creature('orc'), hitPoints: 30 });

  const dice = [
    ...[15, 5], // the initiatives
    ...[2, 3, 6, 14, 4, 5], // Bless, two d20s and the reroll, then the damage
    ...[9, 16], // the saves of the orc
  ];
  const combat = new Combat(loadedRoller(dice), { decide }).register(bless);

  combat.turn.actions.use({
    label: 'Play',
    source: 'game',
    order: play,
    middleware: async (ctx) => {
      if (ctx.value.turn.current === 'doran' && ctx.value.turn.round === 1) {
        // Hold Person: no definition, its data says it all.
        combat.apply(ctx, 'orc', {
          id: 'hold-person',
          source: 'mira',
          until: lasting({ amount: 1, unit: 'minute' }),
          conditions: ['paralyzed'],
          save: { ability: 'wisdom', difficulty: 13, phase: 'end' },
        });
        const made = await combat.attack(ctx, {
          attacker: 'doran',
          target: 'orc',
          weapon: 'mace',
          distance: 5,
        });
        if (made.status === 'success') {
          const { test, damage } = made.value;
          log(`[${test?.rolls}] gives ${test?.result?.total}`);
          log(`critical: ${damage?.critical}, ${damage?.result?.total} damage`);
        }
      }
      await ctx.next();
    },
  });

  let { state } = await combat.begin([doran, orc]);
  const [{ until }] = state.combatants['doran'].effects;
  log(`Bless lasts until ${JSON.stringify(until)}`);
  let result;
  do {
    const { current, round } = state.turn;
    result = await combat.turn.run(state);
    if (result.status === 'success') state = { ...result.value, events: [] };
    if (current === 'orc') {
      const [held] = conditionsOf(state.combatants['orc']);
      log(`Round ${round}, the orc is ${held?.condition ?? 'free'}`);
    }
  } while (result.status === 'success' && state.turn.round < 3);
}
