import {
  createCharacter,
  levelUp,
  maxHitPoints,
  passiveScore,
  savingThrow,
  skillCheck,
  type SheetTest,
} from '@fdw-dnd5/character';
import { d20Pipeline } from '@fdw-dnd5/core';
import { loadedRoller } from '@fdw-tgk/dice';

export default async function run(log: (line: string) => void) {
  const mira = createCharacter({
    id: 'mira',
    abilities: {
      strength: 10,
      dexterity: 16,
      constitution: 14,
      intelligence: 12,
      wisdom: 13,
      charisma: 8,
    },
    classes: [{ name: 'rogue', hitDie: 8, level: 4 }],
    saves: ['dexterity', 'intelligence'],
    skills: { stealth: 'expert', perception: 'proficient' },
  });
  log(`${maxHitPoints(mira)} hit points`);
  log(`Passive perception: ${passiveScore(mira, 'perception')}`);

  // The sheet fills in the test, the pipeline of core rolls it.
  const pipeline = d20Pipeline<SheetTest>(loadedRoller([8, 8, 8]));
  const roll = async (test: SheetTest) => {
    const { value } = await pipeline.run(test);
    const bonuses = value.bonuses.map(
      ({ label, value }) => `${label} ${value}`,
    );
    log(`${value.skill ?? value.kind}: ${bonuses.join(', ')}`);
    log(`= ${value.result?.total}`);
  };
  await roll(skillCheck(mira, 'stealth', { difficulty: 15 }));
  await roll(savingThrow(mira, 'wisdom', { difficulty: 12 }));

  // Level 5: the proficiency bonus goes up, and the skills with it.
  const older = levelUp(mira, { name: 'rogue', hitDie: 8 });
  log(`${maxHitPoints(older)} hit points`);
  await roll(skillCheck(older, 'stealth', { difficulty: 15 }));
}
