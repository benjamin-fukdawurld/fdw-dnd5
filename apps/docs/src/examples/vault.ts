import type { Creature } from '@fdw-dnd5/character';
import { Combat, createCombatant, type Context } from '@fdw-dnd5/combat';
import { MapMagic, spellSlots, type MapCastRequest } from '@fdw-dnd5/magic';
import {
  Space,
  createBattlefield,
  findRoute,
  viewOf,
  type SpaceState,
  type Terrain,
} from '@fdw-dnd5/space';
import { SPELLS, type SpellId } from '@fdw-dnd5/srd/spells';
import { defineOrders } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';
import { parseGrid } from '@fdw-tgk/grid';

const { grid, marks } = parseGrid<Terrain>(
  `
    ##################
    #................#
    #.i.......g......#
    #.l........n.....#
    #................#
    ##################
  `,
  { '#': { solid: true } },
);

const creature = (id: string, more: Partial<Creature> = {}): Creature => ({
  id,
  abilities: {
    strength: 14,
    dexterity: 10,
    constitution: 12,
    intelligence: 18,
    wisdom: 10,
    charisma: 10,
  },
  proficiencyBonus: 4,
  saves: [],
  skills: {},
  ...more,
});
const mage = (id: string, prepared: SpellId[], cantrips: SpellId[] = []) =>
  createCombatant({
    creature: creature(id, {
      spellcasting: [
        {
          id: 'wizard',
          ability: 'intelligence',
          cantrips,
          prepared,
          focus: 'worn',
        },
      ],
    }),
    hitPoints: 60,
    resources: spellSlots([{ progression: 'full', level: 11 }]),
  });

const { play } = defineOrders(['play']);

export default async function run(log: (line: string) => void) {
  const combat = new Combat<SpaceState>(
    loadedRoller([
      ...[18, 15, 10, 5], // Isha, Lysandre, the necromancer and the ghoul
      ...[5, 6, 4, 3, 7], // the cloud appears: 5d8
      ...[4, 15], // the necromancer fails its save, the ghoul does not
      ...[8, 2, 5, 6, 3, 9], // the ghoul ends its turn in it, and fails
    ]),
  );
  const space = new Space(combat);
  const magic = new MapMagic(space, SPELLS);

  const cast = async (
    ctx: Context<SpaceState>,
    id: string,
    spell: SpellId,
    request: MapCastRequest,
  ) => {
    const run = await magic.cast(ctx, id, spell, request);
    log(
      `${id}, ${spell}: ${run.status === 'failure' ? run.reason.code : 'done'}`,
    );
  };
  /** Empty when nothing leads there. */
  const wayOf = (state: SpaceState, id: string, to: { x: number; y: number }) =>
    findRoute(state, id, to)?.path ?? [];
  const walk = async (
    ctx: Context<SpaceState>,
    id: string,
    to: { x: number; y: number },
  ) => {
    await space.move(ctx, id, wayOf(ctx.value, id, to));
    log(placeOf(ctx.value, id));
  };
  /** Its first and last columns. */
  const cloudOf = ({ space: { areas } }: SpaceState) => {
    const columns = areas['cloudkill:lysandre'].squares.map((square) =>
      Number(square.split(',')[0]),
    );
    return `${Math.min(...columns)} to ${Math.max(...columns)}`;
  };
  const placeOf = ({ space: { tokens } }: SpaceState, id: string) =>
    `${id} in ${tokens[id].x},${tokens[id].y}`;

  const turns: Record<
    string,
    (ctx: Context<SpaceState>) => Promise<void> | void
  > = {
    // From one side of the room to the other.
    'isha 1': async (ctx) => {
      const wall = { at: { x: 6.5, y: 1 }, toward: { x: 6.5, y: 5 } };
      await cast(ctx, 'isha', 'wall-of-force', { ...wall, option: 'flat' });
      log(`isha sees the ghoul: ${viewOf(ctx.value, 'isha', 'ghoul')}`);
      const way = wayOf(ctx.value, 'ghoul', { x: 3, y: 2 });
      log(`The ghoul has a way: ${way.length > 0}`);
    },
    'necromancer 1': async (ctx) => {
      await cast(ctx, 'necromancer', 'fire-bolt', { targets: ['isha'] });
      const [wall] = Object.keys(ctx.value.space.areas);
      await cast(ctx, 'necromancer', 'disintegrate', { aimedAt: wall });
      log(`Areas left: ${Object.keys(ctx.value.space.areas).length}`);
    },
    'ghoul 1': async (ctx) => {
      await walk(ctx, 'ghoul', { x: 4, y: 2 });
    },
    // Behind them, with Lysandre.
    'isha 2': async (ctx) => {
      const there = { at: { x: 16, y: 1 }, along: ['lysandre'] };
      await cast(ctx, 'isha', 'dimension-door', there);
      log(`${placeOf(ctx.value, 'isha')}, ${placeOf(ctx.value, 'lysandre')}`);
    },
    'lysandre 2': async (ctx) => {
      await cast(ctx, 'lysandre', 'cloudkill', { at: { x: 8, y: 3 } });
      log(`The cloud, columns ${cloudOf(ctx.value)}`);
    },
    'necromancer 2': async (ctx) => {
      await walk(ctx, 'necromancer', { x: 13, y: 4 });
    },
    // It has just drifted away from her.
    'lysandre 3': ({ value }) => {
      log(`The cloud, columns ${cloudOf(value)}`);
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

  let { state } = await space.begin(
    [
      mage('isha', ['wall-of-force', 'dimension-door']),
      mage('lysandre', ['cloudkill']),
      mage('necromancer', ['disintegrate'], ['fire-bolt']),
      createCombatant({ creature: creature('ghoul'), hitPoints: 60 }),
    ],
    createBattlefield({
      grid,
      tokens: {
        isha: { ...marks['i'][0], side: 'heroes' },
        lysandre: { ...marks['l'][0], side: 'heroes' },
        necromancer: { ...marks['n'][0], side: 'vault' },
        ghoul: { ...marks['g'][0], side: 'vault' },
      },
    }),
  );
  // Two rounds, then the first turns of the third one.
  for (let turn = 0; turn < 10; turn += 1) {
    const result = await combat.turn.run(state);
    if (result.status === 'success') state = { ...result.value, events: [] };
    if (turn !== 5 && turn !== 7) continue;
    const { necromancer, ghoul } = state.combatants;
    log(
      `necromancer ${necromancer.hitPoints.current}, ghoul ${ghoul.hitPoints.current}`,
    );
  }
}
