import type { Creature } from '@fdw-dnd5/character';
import { Combat, createCombatant, type Context } from '@fdw-dnd5/combat';
import { MapMagic, spellSlots } from '@fdw-dnd5/magic';
import {
  Space,
  createBattlefield,
  findRoute,
  lightAt,
  type SpaceState,
  type Terrain,
} from '@fdw-dnd5/space';
import { SPELLS } from '@fdw-dnd5/srd/spells';
import { defineOrders } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';
import { parseGrid } from '@fdw-tgk/grid';

const { grid, marks } = parseGrid<Terrain>(
  `
    ############
    #...####...#
    #i.......g.#
    #l..####.b.#
    ############
  `,
  { '#': { solid: true } },
);
const at = (mark: string) => marks[mark][0];

const creature = (id: string, more: Partial<Creature> = {}): Creature => ({
  id,
  abilities: {
    strength: 14,
    dexterity: 10,
    constitution: 12,
    intelligence: 16,
    wisdom: 16,
    charisma: 10,
  },
  proficiencyBonus: 2,
  saves: [],
  skills: {},
  ...more,
});
const caster = (id: string, spell: string) =>
  createCombatant({
    creature: creature(id, {
      spellcasting: [
        {
          id: 'caster',
          ability: 'wisdom',
          cantrips: [],
          prepared: [spell],
          focus: 'worn',
        },
      ],
    }),
    hitPoints: 24,
    resources: spellSlots([{ progression: 'full', level: 3 }]),
  });

const { play } = defineOrders(['play']);

export default async function run(log: (line: string) => void) {
  const combat = new Combat<SpaceState>(
    loadedRoller([
      ...[18, 15, 10, 5], // Isha, Lysandre, the ghoul and the brute
      ...[4, 6], // the ghoul slips, and again as its turn ends in the grease
      ...[9, 3, 8], // the beam comes over it: 2d10, then its save
      ...[5, 4, 6, 15], // its turn ends in the grease and in the beam
    ]),
  );
  const space = new Space(combat);
  const magic = new MapMagic(space, SPELLS);

  const advance = async (ctx: Context<SpaceState>, id: string) => {
    const route = findRoute(ctx.value, id, { x: 5, y: 2 });
    const { path, refusal } = await space.move(ctx, id, route?.path ?? []);
    const why = refusal ? `stopped: ${refusal.code}` : 'arrived';
    log(`${id} goes ${path.length} squares, ${why}`);
  };
  const hitPoints = ({ combatants }: SpaceState) =>
    ['ghoul', 'brute']
      .map((id) => `${id} ${combatants[id].hitPoints.current}`)
      .join(', ');

  combat.turn.actions.use({
    source: 'game',
    order: play,
    middleware: async (ctx) => {
      const { current, round } = ctx.value.turn;
      if (current === 'isha' && round === 1) {
        // A square of 10 feet, at the end of the corridor.
        await magic.cast(ctx, 'isha', 'grease', { at: { x: 7, y: 2 } });
        const { squares } = ctx.value.space.areas['grease:isha'];
        log(`Grease on ${squares.join(' ')}`);
      } else if (current === 'lysandre' && round === 1) {
        await magic.cast(ctx, 'lysandre', 'moonbeam', {
          at: { x: 4.5, y: 2.5 },
        });
        log(`Light in the beam: ${lightAt(ctx.value, { x: 4, y: 2 })}`);
      } else if (current === 'lysandre' && round === 2) {
        const to = { x: 7.5, y: 2.5 };
        const moved = await magic.move(ctx, 'lysandre', 'moonbeam', to);
        log(`Moonbeam moves: ${moved.status}, ${hitPoints(ctx.value)}`);
      } else if (current === 'lysandre') {
        await magic.dismiss(ctx, 'lysandre', 'moonbeam');
        const left = Object.keys(ctx.value.space.areas);
        log(`Without the concentration: ${left.join(', ')}`);
      } else if (current === 'ghoul' && round === 1) {
        await advance(ctx, 'ghoul');
      }
      await ctx.next();
    },
  });

  let { state } = await space.begin(
    [
      caster('isha', 'grease'),
      caster('lysandre', 'moonbeam'),
      ...['ghoul', 'brute'].map((id) =>
        createCombatant({ creature: creature(id), hitPoints: 30 }),
      ),
    ],
    createBattlefield({
      grid,
      ambient: 'dark',
      tokens: {
        isha: { ...at('i'), side: 'heroes' },
        lysandre: { ...at('l'), side: 'heroes' },
        ghoul: { ...at('g'), side: 'crypt' },
        brute: { ...at('b'), side: 'crypt' },
      },
    }),
  );
  // Two rounds, then the first turns of the third one.
  for (let turn = 0; turn < 10; turn += 1) {
    const result = await combat.turn.run(state);
    if (result.status === 'success') state = { ...result.value, events: [] };
    if (state.turn.current === 'brute') {
      log(`The turn of the ghoul ends: ${hitPoints(state)}`);
    }
  }
}
