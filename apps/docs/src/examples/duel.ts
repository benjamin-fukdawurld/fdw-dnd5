import type { Creature } from '@fdw-dnd5/character';
import {
  Combat,
  createCombatant,
  type CombatState,
  type Context,
} from '@fdw-dnd5/combat';
import { scriptedDecisions, type Decide } from '@fdw-dnd5/effects';
import { Magic, spellSlots, spellSlotsOf } from '@fdw-dnd5/magic';
import { SPELLS, type SpellId } from '@fdw-dnd5/srd/spells';
import { defineOrders } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';

const wizard = (id: string, prepared: SpellId[]) => {
  const creature: Creature = {
    id,
    abilities: {
      strength: 8,
      dexterity: 14,
      constitution: 12,
      intelligence: 16,
      wisdom: 12,
      charisma: 10,
    },
    proficiencyBonus: 3,
    saves: ['intelligence', 'wisdom'],
    skills: {},
    spellcasting: [
      {
        id: 'wizard',
        ability: 'intelligence',
        cantrips: ['fire-bolt'],
        prepared,
        focus: 'worn',
      },
    ],
  };
  return createCombatant({
    creature,
    hitPoints: 30,
    deathSaves: true,
    resources: spellSlots([{ progression: 'full', level: 5 }]),
  });
};

const { play } = defineOrders(['play']);
const FEET = 30;

export default async function run(log: (line: string) => void) {
  const answers = scriptedDecisions([
    { kind: 'reaction', answer: true }, // Varro: the shield
    { kind: 'choice', answer: ['spell-slot:1'] },
    { kind: 'reaction', answer: true }, // Iris: the counterspell
    { kind: 'reaction', answer: true }, // Iris: the bolt that she holds
    { kind: 'reaction', answer: null }, // Varro: no shield this time
  ]);
  const decide: Decide = async (kind, question, signal) => {
    const answer = await answers(kind, question, signal);
    const { creature, source } = question;
    log(`${creature}, ${kind} for ${source}: ${answer ?? 'no'}`);
    return answer;
  };
  const combat = new Combat(
    loadedRoller([
      ...[15, 10], // Iris, then Varro
      ...[2, 3, 4], // the three missiles
      6, // Varro does not resist the counterspell
      ...[14, 7], // the bolt hits
    ]),
    { decide },
  );
  const magic = new Magic(combat, SPELLS);

  const slots = ({ combatants }: CombatState, id: string) =>
    spellSlotsOf(combatants[id].resources)
      .map(({ left, max }) => `${left}/${max}`)
      .join(', ');
  const cast = async (
    ctx: Context<CombatState>,
    id: string,
    spell: SpellId,
    target: string,
  ) => {
    const run = await magic.cast(ctx, id, spell, {
      targets: [{ id: target, distance: id === target ? 0 : FEET }],
    });
    if (run.status === 'failure') return log(`Refused: ${run.reason.code}`);
    const { counteredBy, outcomes } = run.value;
    if (counteredBy) return log(`${spell}: countered by ${counteredBy}`);
    for (const { damage, dispelled = [] } of outcomes) {
      if (damage) log(`${spell}: ${damage.result?.total} damage`);
      for (const { spell: other, ended } of dispelled) {
        log(`${spell}: ${other} ${ended ? 'ends' : 'holds'}`);
      }
    }
  };

  combat.turn.actions.use({
    source: 'game',
    order: play,
    middleware: async (ctx) => {
      const { current, round } = ctx.value.turn;
      if (current === 'iris' && round === 1) {
        await cast(ctx, 'iris', 'magic-missile', 'varro');
      } else if (current === 'varro' && round === 1) {
        await cast(ctx, 'varro', 'hold-person', 'iris');
        log(`Slots of varro: ${slots(ctx.value, 'varro')}`);
      } else if (current === 'iris' && round === 2) {
        const trigger = 'Varro leaves his pillar';
        await magic.ready(ctx, 'iris', 'fire-bolt', { trigger });
      } else if (current === 'varro') {
        // He leaves it.
        const run = await magic.release(ctx, 'iris', {
          targets: [{ id: 'varro', distance: FEET }],
        });
        if (run.status === 'success') {
          log(`fire-bolt: ${run.value?.outcomes[0].damage?.result?.total}`);
        }
        await cast(ctx, 'varro', 'invisibility', 'varro');
      } else {
        await cast(ctx, 'iris', 'dispel-magic', 'varro');
      }
      await ctx.next();
    },
  });

  let { state } = await combat.begin([
    wizard('iris', ['magic-missile', 'counterspell', 'dispel-magic']),
    wizard('varro', ['shield', 'hold-person', 'invisibility']),
  ]);
  for (let turn = 0; turn < 5; turn += 1) {
    const result = await combat.turn.run(state);
    if (result.status === 'failure') throw new Error(result.reason.code);
    state = { ...result.value, events: [] };
  }
  const { hitPoints, effects } = state.combatants['varro'];
  log(`varro: ${hitPoints.current} hit points, ${effects.length} effect`);
}
