import {
  createBuild,
  pick,
  resolveBuild,
  type Sheet,
} from '@fdw-dnd5/character';
import { Combat, combatantOf, valueOf } from '@fdw-dnd5/combat';
import { resourceLeft, type Decide } from '@fdw-dnd5/effects';
import {
  Space,
  aim,
  coverSituation,
  createBattlefield,
  creaturesIn,
  type SpaceState,
  type Terrain,
} from '@fdw-dnd5/space';
import { CATALOG } from '@fdw-dnd5/srd/catalog';
import { TRAITS, breathe, spreadWings } from '@fdw-dnd5/srd/traits';
import { WEAPONS } from '@fdw-dnd5/srd/weapons';
import { defineOrders } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';
import { parseGrid } from '@fdw-tgk/grid';

const { grid, marks } = parseGrid<Terrain>(
  `
    ........
    .r...o..
    ......g.
    ........
  `,
  {},
);

/** A fighter of a species; the choices left open do not matter here. */
function fighter(id: string, species: string, level: number): Sheet {
  const build = createBuild({
    id,
    abilities: {
      method: 'standard-array',
      scores: {
        strength: 15,
        dexterity: 13,
        constitution: 14,
        intelligence: 8,
        wisdom: 12,
        charisma: 10,
      },
    },
    species,
    levels: Array.from({ length: level }, () => ({ class: 'fighter' })),
  });
  const { sheet } = resolveBuild(
    pick(build, 'species/dragonborn/ancestry', 'red-dragon'),
    CATALOG,
  );
  return sheet as Sheet;
}

const { play } = defineOrders(['play']);

export default async function run(log: (line: string) => void) {
  const ready = (sheet: Sheet) =>
    combatantOf(sheet, {
      traits: TRAITS,
      gear: { weapons: [WEAPONS.longsword] },
      wielded: ['longsword'],
      attacksPerAction: 2,
    });
  const rhaz = ready(fighter('rhaz', 'dragonborn', 5));
  log(Object.keys(rhaz.resources).join(', '));

  // Whatever a trait offers, its bearer takes it: here, to stay up.
  const decide: Decide = (_, { creature, source }) => {
    log(`${creature} uses ${source}`);
    return [creature] as never;
  };
  const roller = loadedRoller([
    ...[18, 9, 1, 11], // the initiatives; the halfling rolls its 1 again
    ...[8, 7], // the breath
    ...[4, 15], // the saving throws
    ...[12, 5], // the longsword
  ]);
  const combat = new Combat<SpaceState>(roller, { decide, traits: TRAITS });
  const space = new Space(combat);

  combat.turn.actions.use({
    label: 'Play',
    source: 'game',
    order: play,
    middleware: async (ctx) => {
      await spreadWings(combat, ctx, 'rhaz');
      await space.move(
        ctx,
        'rhaz',
        [
          { x: 2, y: 1, elevation: 5 },
          { x: 3, y: 1, elevation: 5 },
        ],
        { movement: 'fly' },
      );

      const targets = creaturesIn(ctx.value, {
        shape: 'cone',
        length: 15,
        ...aim(ctx.value, 'rhaz', 'grish'),
      }).map(({ id, cover }) => ({ id, situation: coverSituation(cover) }));
      const blast = await breathe(combat, ctx, 'rhaz', targets);
      for (const { id } of valueOf(ctx, blast)) {
        const { current } = ctx.value.combatants[id].hitPoints;
        log(`${id}: ${current} HP left`);
      }

      // The breath took the place of one attack; there is another one.
      await space.move(ctx, 'rhaz', [{ x: 4, y: 1 }], { movement: 'fly' });
      await space.attack(ctx, {
        attacker: 'rhaz',
        target: 'grish',
        weapon: 'longsword',
      });

      const { combatants, events } = ctx.value;
      log(events.map(({ name }) => name).join(', '));
      const left = resourceLeft(combatants['rhaz'].resources, 'breath-weapon');
      log(`Breaths left: ${left}`);
      await ctx.next();
    },
  });

  const { state, initiative } = await space.begin(
    [
      rhaz,
      ready(fighter('grish', 'orc', 1)),
      ready(fighter('pim', 'halfling', 2)),
    ],
    createBattlefield({
      grid,
      tokens: {
        rhaz: { ...marks['r'][0], side: 'heroes' },
        grish: { ...marks['o'][0], side: 'raiders' },
        pim: { ...marks['g'][0], side: 'raiders' },
      },
    }),
  );
  log(
    initiative.map(({ creature, rolls }) => `${creature} ${rolls}`).join(', '),
  );
  await combat.turn.run(state);
}
