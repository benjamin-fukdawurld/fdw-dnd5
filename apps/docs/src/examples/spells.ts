import type { Creature } from '@fdw-dnd5/character';
import {
  Combat,
  concentrationOf,
  createCombatant,
  type CombatState,
  type Context,
} from '@fdw-dnd5/combat';
import { createGear } from '@fdw-dnd5/equipment';
import {
  Magic,
  spellSlots,
  spellSlotsOf,
  type CastRequest,
} from '@fdw-dnd5/magic';
import { SPELLS, type SpellId } from '@fdw-dnd5/srd/spells';
import { WEAPONS } from '@fdw-dnd5/srd/weapons';
import { defineOrders } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';

const creature = (id: string, more: Partial<Creature> = {}): Creature => ({
  id,
  abilities: {
    strength: 12,
    dexterity: 14,
    constitution: 14,
    intelligence: 10,
    wisdom: 10,
    charisma: 10,
  },
  proficiencyBonus: 2,
  saves: [],
  skills: {},
  ...more,
});

// A cleric of level 5: a difficulty of 14.
const oren = createCombatant({
  creature: creature('oren', {
    abilities: { ...creature('').abilities, wisdom: 16 },
    proficiencyBonus: 3,
    spellcasting: [
      {
        id: 'cleric',
        ability: 'wisdom',
        cantrips: ['sacred-flame'],
        prepared: ['hold-person', 'healing-word'],
        focus: 'worn',
        level: 5,
      },
    ],
  }),
  hitPoints: 38,
  deathSaves: true,
  resources: spellSlots([{ progression: 'full', level: 5 }]),
});
const thug = createCombatant({ creature: creature('thug'), hitPoints: 32 });
const goblin = createCombatant({
  creature: creature('goblin'),
  gear: createGear({
    weapons: [WEAPONS.shortbow],
    training: { armor: [], weapons: ['simple'] },
  }),
  wielded: ['shortbow'],
  ammunition: { arrow: 20 },
  hitPoints: 10,
});

const { play } = defineOrders(['play']);

export default async function run(log: (line: string) => void) {
  const combat = new Combat(
    loadedRoller([
      ...[18, 12, 5], // the initiative of Oren, the thug and the goblin
      ...[4, 7], // the thug fails, and again at the end of its turn
      ...[15, 4, 12], // an arrow, its damage, then Oren holds on
      ...[3, 2], // the healing word
      ...[6, 7], // the sacred flame: nobody paralyzed dodges it
      9, // the thug still fails
      ...[16, 6, 5], // another arrow, and Oren loses the spell
    ]),
  );
  const magic = new Magic(combat, SPELLS);

  const cast = async (
    ctx: Context<CombatState>,
    spell: SpellId,
    request?: CastRequest,
  ) => {
    const run = await magic.cast(ctx, 'oren', spell, request);
    if (run.status === 'failure') {
      return log(`${spell} refused: ${run.reason.code}`);
    }
    for (const { id, affected, damage, healing } of run.value.outcomes) {
      const amount = damage?.result?.total ?? healing?.total ?? '';
      log(`${spell} on ${id}: ${affected ? 'affected' : 'safe'} ${amount}`);
    }
  };

  const target = { targets: [{ id: 'thug', distance: 30 }] };
  combat.turn.actions.use({
    source: 'game',
    order: play,
    middleware: async (ctx) => {
      const { current, round } = ctx.value.turn;
      if (current === 'oren' && round === 1) {
        await cast(ctx, 'hold-person', target);
        await cast(ctx, 'healing-word', { targets: ['oren'] });
      } else if (current === 'oren') {
        await cast(ctx, 'healing-word', { targets: ['oren'] });
        await cast(ctx, 'sacred-flame', target);
      } else if (current === 'goblin') {
        await combat.attack(ctx, {
          attacker: 'goblin',
          target: 'oren',
          weapon: 'shortbow',
          distance: 60,
        });
      }
      await ctx.next();
    },
  });

  let { state } = await combat.begin([oren, thug, goblin]);
  for (let turn = 0; turn < 6; turn += 1) {
    const who = state.turn.current;
    const run = await combat.turn.run(state);
    if (run.status === 'success') state = { ...run.value, events: [] };
    const { combatants } = state;
    const on = concentrationOf(combatants['oren'])?.data['on'];
    log(
      `After ${who}: oren ${combatants['oren'].hitPoints.current} HP, ` +
        `concentrates on ${on ?? 'nothing'}`,
    );
  }
  const slots = spellSlotsOf(state.combatants['oren'].resources);
  log(`Slots: ${slots.map(({ left, max }) => `${left}/${max}`).join(', ')}`);
  log(`On the thug: ${state.combatants['thug'].effects.length} effect`);
}
