import { createBuild, resolveBuild, type Sheet } from '@fdw-dnd5/character';
import {
  Combat,
  combatantOf,
  fallAsleep,
  hitDiceLeft,
  longRest,
  shortRest,
  type Combatant,
  type Rest,
  type Result,
} from '@fdw-dnd5/combat';
import {
  HEROIC_INSPIRATION,
  hasCondition,
  resourceLeft,
  type Decide,
} from '@fdw-dnd5/effects';
import { CATALOG } from '@fdw-dnd5/srd/catalog';
import { TRAITS } from '@fdw-dnd5/srd/traits';
import { loadedRoller } from '@fdw-tgk/dice';

/** A fighter of level 5; the choices left open do not matter here. */
function fighter(id: string, species: string, current: number): Combatant {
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
    levels: Array.from({ length: 5 }, () => ({ class: 'fighter' })),
  });
  const { sheet } = resolveBuild(build, CATALOG);
  const ready = combatantOf(sheet as Sheet, { traits: TRAITS });
  return { ...ready, hitPoints: { ...ready.hitPoints, current } };
}

export default async function run(log: (line: string) => void) {
  // Mira spends two hit dice, then keeps the others.
  const answers = [['hit-dice:d10'], ['hit-dice:d10'], null];
  const decide: Decide = () => (answers.shift() ?? null) as never;
  const roller = loadedRoller([
    ...[7, 4], // the hit dice of Mira at noon
    5, // the bite of the wolf
  ]);
  const combat = new Combat(roller, { traits: TRAITS, decide });

  const show = ({ creature: { id }, hitPoints, resources }: Combatant) => {
    const dice = hitDiceLeft(resources).map(
      ({ left, faces }) => `${left}d${faces}`,
    );
    log(`${id}: ${hitPoints.current}/${hitPoints.max} HP, ${dice} left`);
  };
  const tell = (id: string, rest: Result<Rest>) => {
    if (rest.status === 'failure') return log(`${id}: ${rest.reason.code}`);
    const { hours, finished } = rest.value;
    log(`${id}: ${hours} h, ${finished ? 'finished' : 'interrupted'}`);
  };

  const party = [fighter('mira', 'human', 12), fighter('elion', 'elf', 30)];
  await combat.outside(party, async (ctx) => {
    const seen = (id: string) => ctx.value.combatants[id];
    // Noon: an hour of rest.
    tell('mira', await shortRest(combat, ctx, 'mira'));
    show(seen('mira'));

    // Night: an elf does not sleep. A wolf comes after 3 hours.
    for (const id of ['mira', 'elion']) combat.change(ctx, id, fallAsleep);
    const asleep = ['mira', 'elion'].filter((id) =>
      hasCondition(seen(id), 'unconscious'),
    );
    log(`Asleep: ${asleep}`);
    const interruptedAfter = 3;
    for (const id of ['mira', 'elion']) {
      tell(id, await longRest(combat, ctx, id, { interruptedAfter }));
    }
    const parts = [{ dice: '1d6', type: 'piercing' as const }];
    await combat.damage(ctx, { target: 'mira', parts });
    log(`Awake: ${!hasCondition(seen('mira'), 'unconscious')}`);

    // The wolf is gone: they go back to rest, an hour longer.
    for (const id of ['mira', 'elion']) {
      tell(id, await longRest(combat, ctx, id));
      show(seen(id));
    }
    const { resources } = seen('mira');
    log(`Inspiration: ${resourceLeft(resources, HEROIC_INSPIRATION)}`);
    tell('mira', await longRest(combat, ctx, 'mira'));
  });
}
