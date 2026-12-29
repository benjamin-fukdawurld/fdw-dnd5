import {
  abilityModifier,
  createD20Test,
  d20Order,
  d20Pipeline,
} from '@fdw-dnd5/core';
import { before } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';
import { createCursor } from '@fdw-tgk/turn';

export default async function run(log: (line: string) => void) {
  const pipeline = d20Pipeline(loadedRoller([12, 9, 15]));

  // The goblin is surprised: disadvantage, so two d20s for it.
  pipeline.use({
    source: 'surprise',
    order: before(d20Order.roll),
    middleware: async (ctx) => {
      if (ctx.value.creature === 'goblin') {
        ctx.update((test) => {
          test.disadvantage.push('surprised');
        });
      }
      await ctx.next();
    },
  });

  const dexterity = { knight: 10, goblin: 14 };
  const newcomers = [];
  for (const [id, score] of Object.entries(dexterity)) {
    // No difficulty: there is nothing to beat, only a total.
    const { value } = await pipeline.run(
      createD20Test({
        kind: 'check',
        creature: id,
        ability: 'dexterity',
        bonuses: [{ label: 'dexterity', value: abilityModifier(score) }],
      }),
    );
    const initiative = value.result?.total ?? 0;
    log(`${id}: [${value.rolls.join(', ')}] gives ${initiative}`);
    newcomers.push({ id, initiative });
  }

  // The turns of @fdw-tgk/turn take it from there.
  log(`First: ${createCursor(newcomers).current}`);
}
