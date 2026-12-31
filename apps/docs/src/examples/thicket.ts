import type { Creature } from '@fdw-dnd5/character';
import {
  Combat,
  createCombatant,
  valueOf,
  type CombatState,
  type CombatantInput,
  type Context,
  type Result,
} from '@fdw-dnd5/combat';
import type { ChoiceQuestion, Decide } from '@fdw-dnd5/effects';
import { createGear } from '@fdw-dnd5/equipment';
import { Magic, spellSlots, type Casting } from '@fdw-dnd5/magic';
import { SPELL_TEXTS } from '@fdw-dnd5/srd/spell-texts';
import { SPELLS, type SpellId } from '@fdw-dnd5/srd/spells';
import { WEAPONS } from '@fdw-dnd5/srd/weapons';
import { defineOrders } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';

/** Someone of level 5, with the spells it has prepared. */
const someone = (
  id: string,
  prepared: SpellId[],
  creature: Partial<Creature> = {},
  input: Partial<CombatantInput> = {},
) =>
  createCombatant({
    creature: {
      id,
      abilities: {
        strength: 16,
        dexterity: 10,
        constitution: 12,
        intelligence: 10,
        wisdom: 16,
        charisma: 16,
      },
      proficiencyBonus: 3,
      saves: [],
      skills: { athletics: 'proficient' },
      spellcasting: [
        {
          id: 'magic',
          ability: 'wisdom',
          cantrips: [],
          prepared,
          focus: 'worn',
        },
      ],
      ...creature,
    },
    hitPoints: 30,
    resources: spellSlots([{ progression: 'full', level: 5 }]),
    ...input,
  });

const { play } = defineOrders(['play']);

export default async function run(log: (line: string) => void) {
  const decide: Decide = async (_kind, question) => {
    // Only the slot of the smite is asked for here.
    const { creature, source, options } = question as ChoiceQuestion;
    log(`${creature} may cast ${source} with ${options.join(' or ')}`);
    return [options[0]] as never;
  };
  const combat = new Combat(
    loadedRoller([
      ...[18, 15, 12, 9, 3], // the hermit, Nera, Bran, Sol, then the skeleton
      ...[14, 4], // the thicket: Nera slips out of it, Bran does not
      ...[13, 6, 6, 2, 11, 5, 3, 1, 16], // the orb goes from one to the other
      15, // Bran tears the vines
      ...[12, 7, 17], // the weapon of Sol, and the hermit holds on
      ...[13, 5, 4, 6, 3], // the sword of Bran, and his smite
      ...[14, 8], // the weapon again
    ]),
    { decide },
  );
  const magic = new Magic(combat, SPELLS);

  type Act = (ctx: Context<CombatState>) => Promise<void>;
  const tell = (ctx: Context<CombatState>, run: Result<Casting>) => {
    const { spell, outcomes } = valueOf(ctx, run);
    for (const { id, affected, damage } of outcomes) {
      const what = damage ? `${damage.result?.total} damage` : 'caught';
      log(`${spell}, ${id}: ${affected ? what : 'nothing'}`);
    }
  };
  const far = (...ids: string[]) => ids.map((id) => ({ id, distance: 30 }));

  const turns: Record<string, Act> = {
    'hermit 1': async (ctx) => {
      const targets = ['nera', 'bran'];
      tell(
        ctx,
        await magic.cast(ctx, 'hermit', 'entangle', {
          distance: 30,
          targets,
        }),
      );
    },
    'nera 1': async (ctx) => {
      tell(
        ctx,
        await magic.cast(ctx, 'nera', 'chromatic-orb', {
          option: 'cold',
          materials: true,
          targets: far('skeleton', 'hermit'),
        }),
      );
    },
    'bran 1': async (ctx) => {
      const test = valueOf(ctx, await magic.undo(ctx, 'bran', 'entangle'));
      log(`bran tears the vines: ${test?.result?.total}`);
    },
    'sol 1': async (ctx) => {
      tell(
        ctx,
        await magic.cast(ctx, 'sol', 'spiritual-weapon', {
          targets: far('hermit'),
        }),
      );
    },
    'bran 2': async (ctx) => {
      const run = await combat.attack(ctx, {
        attacker: 'bran',
        target: 'skeleton',
        weapon: 'longsword',
        distance: 5,
      });
      const { damage } = valueOf(ctx, run);
      log(`bran hits: ${damage?.result?.total} damage`);
    },
    'sol 2': async (ctx) => {
      tell(
        ctx,
        await magic.again(ctx, 'sol', 'spiritual-weapon', {
          targets: far('hermit'),
        }),
      );
      const { dead } = ctx.value.combatants['hermit'];
      log(`The hermit is dead: ${dead}`);
      const spell = 'speak-with-dead';
      tell(ctx, await magic.cast(ctx, 'sol', spell));
      const [first] = String(SPELL_TEXTS[spell]).split('. ');
      log(`${spell}, up to the game: ${first}.`);
    },
  };
  combat.turn.actions.use({
    source: 'game',
    order: play,
    middleware: async (ctx) => {
      const { current, round } = ctx.value.turn;
      await turns[`${current} ${round}`]?.(ctx);
      await ctx.next();
    },
  });

  const gear = createGear({
    weapons: [WEAPONS.longsword],
    training: { armor: [], weapons: ['martial'], masteries: [] },
  });
  let { state } = await combat.begin([
    someone('hermit', ['entangle']),
    someone('nera', ['chromatic-orb']),
    someone('bran', ['divine-smite'], {}, { gear, wielded: ['longsword'] }),
    someone('sol', ['spiritual-weapon', 'speak-with-dead']),
    someone('skeleton', [], { type: 'undead' }),
  ]);
  for (let turn = 0; turn < 9; turn += 1) {
    const result = await combat.turn.run(state);
    if (result.status === 'success') state = { ...result.value, events: [] };
  }
}
