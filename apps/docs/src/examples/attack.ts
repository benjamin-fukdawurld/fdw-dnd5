import {
  abilityModifier,
  createD20Test,
  d20Order,
  d20Pipeline,
  proficiencyBonus,
  resolveD20,
} from '@fdw-dnd5/core';
import { before } from '@fdw-kit/pipeline';
import { loadedRoller, rollDice } from '@fdw-tgk/dice';

export default async function run(log: (line: string) => void) {
  // Loaded dice; randomRoller() in a real game.
  const roller = loadedRoller([11, 2, 11, 2, 11]);
  const pipeline = d20Pipeline(roller);

  const attack = createD20Test({
    kind: 'attack',
    creature: 'knight',
    ability: 'strength',
    difficulty: 17, // the armor class of the goblin
    bonuses: [
      { label: 'strength', value: abilityModifier(16) },
      { label: 'proficiency', value: proficiencyBonus(1) },
    ],
  });
  const strike = async () => {
    const { value, journal } = await pipeline.run(attack);
    const { total, success } = value.result ?? {};
    log(`${total} against ${value.difficulty}: ${success ? 'hit' : 'miss'}`);
    return journal;
  };

  await strike();

  // Bless: one more d4, known before the d20 is thrown.
  pipeline.use({
    label: 'Bless',
    source: 'bless',
    order: before(d20Order.roll),
    middleware: async (ctx) => {
      const { total } = rollDice('1d4', roller);
      ctx.update((test) => {
        test.bonuses.push({ label: 'bless', value: total });
      });
      await ctx.next();
    },
  });
  await strike();

  // Shield: a reaction to a hit, once the d20 is known.
  pipeline.use({
    label: 'Shield',
    source: 'shield',
    order: before(d20Order.resolve),
    middleware: async (ctx) => {
      if (resolveD20(ctx.value).success) {
        ctx.update((test) => {
          if (test.difficulty !== null) test.difficulty += 5;
        });
      }
      await ctx.next();
    },
  });
  const journal = await strike();
  for (const { label } of journal) log(`- ${label}`);
}
