import type { Creature } from '@fdw-dnd5/character';
import { Combat, createCombatant, type Context } from '@fdw-dnd5/combat';
import { MapMagic, spellSlots, type MapCastRequest } from '@fdw-dnd5/magic';
import {
  Space,
  createBattlefield,
  findRoute,
  type SpaceState,
  type Terrain,
} from '@fdw-dnd5/space';
import { SPELLS, type SpellId } from '@fdw-dnd5/srd/spells';
import { defineOrders } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';
import { parseGrid } from '@fdw-tgk/grid';

const { grid, marks } = parseGrid<Terrain>(
  `
    ####################
    #..................#
    #.i...............v#
    #.l......g.........#
    #..................#
    ####################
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
  proficiencyBonus: 6,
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
    hitPoints: 90,
    resources: spellSlots([{ progression: 'full', level: 17 }]),
  });

const { play } = defineOrders(['play']);

export default async function run(log: (line: string) => void) {
  const combat = new Combat<SpaceState>(
    loadedRoller([
      ...[18, 15, 10, 5], // Isha, Lysandre, Varro and the golem
      1, // 1d4 + 1 turns in a row for Varro
      ...[4, 2, 6, 3, 5, 1, 4, 6, 2, 3, 5, 4], // the fireball: 12d6
      3, // and 1d6 for the turn of Lysandre that has ended
      8, // the golem fails its save
    ]),
  );
  const space = new Space(combat);
  const magic = new MapMagic(space, SPELLS);

  const cast = async (
    ctx: Context<SpaceState>,
    id: string,
    spell: SpellId,
    request: MapCastRequest = {},
  ) => {
    const run = await magic.cast(ctx, id, spell, {
      ...request,
      materials: true,
    });
    if (run.status === 'failure') {
      log(`${id}, ${spell}: ${run.reason.code}`);
      return;
    }
    const reached = run.value.outcomes.filter(({ affected }) => affected);
    const names = reached.map((one) => one.id).join() || 'nobody';
    log(`${id}, ${spell}: affects ${names}`);
  };
  const healthOf = ({ combatants }: SpaceState, id: string) => {
    const { dead, hitPoints } = combatants[id];
    return `${id}: ${dead ? 'dead' : hitPoints.current}`;
  };

  // By who plays, and the number of its turn.
  const turns: Record<
    string,
    (ctx: Context<SpaceState>) => Promise<void> | void
  > = {
    'isha 1': async (ctx) => {
      await cast(ctx, 'isha', 'forcecage', { at: 'golem', option: 'cage' });
    },
    'lysandre 1': async (ctx) => {
      await cast(ctx, 'lysandre', 'delayed-blast-fireball', { at: 'golem' });
    },
    'varro 1': async (ctx) => {
      await cast(ctx, 'varro', 'time-stop');
    },
    'varro 2': async (ctx) => {
      const way = findRoute(ctx.value, 'varro', { x: 17, y: 4 });
      await space.move(ctx, 'varro', way?.path ?? []);
    },
    'varro 3': async (ctx) => {
      await cast(ctx, 'varro', 'antimagic-field');
    },
    'golem 1': async (ctx) => {
      const { x, y } = ctx.value.space.tokens['golem'];
      // One step is free, the next one is not.
      for (const step of [1, 2]) {
        const place = { x: x - step, y };
        const { refusal } = await space.move(ctx, 'golem', [place]);
        log(`golem, to ${place.x},${place.y}: ${refusal?.code ?? 'done'}`);
      }
    },
    'isha 2': async (ctx) => {
      await cast(ctx, 'isha', 'fire-bolt', { targets: ['varro'] });
      log(healthOf(ctx.value, 'varro'));
    },
    'lysandre 2': async (ctx) => {
      await magic.dismiss(ctx, 'lysandre', 'delayed-blast-fireball');
      log(healthOf(ctx.value, 'golem'));
    },
    // He cannot cast there either.
    'varro 4': async (ctx) => {
      await cast(ctx, 'varro', 'fire-bolt', { targets: ['isha'] });
    },
    'isha 3': async (ctx) => {
      await cast(ctx, 'isha', 'power-word-kill', { targets: ['golem'] });
      log(healthOf(ctx.value, 'golem'));
    },
  };
  const played: Record<string, number> = {};
  combat.turn.actions.use({
    source: 'game',
    order: play,
    middleware: async (ctx) => {
      const id = ctx.value.turn.current as string;
      played[id] = (played[id] ?? 0) + 1;
      log(`-- ${id}`);
      await turns[`${id} ${played[id]}`]?.(ctx);
      await ctx.next();
    },
  });

  let { state } = await space.begin(
    [
      mage('isha', ['forcecage', 'power-word-kill'], ['fire-bolt']),
      mage('lysandre', ['delayed-blast-fireball']),
      mage('varro', ['time-stop', 'antimagic-field'], ['fire-bolt']),
      createCombatant({ creature: creature('golem'), hitPoints: 140 }),
    ],
    createBattlefield({
      grid,
      tokens: {
        isha: { ...marks['i'][0], side: 'heroes' },
        lysandre: { ...marks['l'][0], side: 'heroes' },
        varro: { ...marks['v'][0], side: 'tower' },
        golem: { ...marks['g'][0], side: 'tower' },
      },
    }),
  );
  // Two rounds, with the turns that Varro steals, then the one of Isha.
  for (let turn = 0; turn < 11; turn += 1) {
    const result = await combat.turn.run(state);
    if (result.status === 'success') state = { ...result.value, events: [] };
  }
}
