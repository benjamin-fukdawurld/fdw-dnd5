import {
  createCharacter,
  skillCheck,
  type SheetTest,
} from '@fdw-dnd5/character';
import { d20Pipeline } from '@fdw-dnd5/core';
import {
  armorClass,
  createGear,
  gearEffect,
  gearSource,
  weaponAttack,
  weaponDamage,
  type Weapon,
} from '@fdw-dnd5/equipment';
import { formatDice, loadedRoller } from '@fdw-tgk/dice';

const longsword: Weapon = {
  id: 'longsword',
  category: 'martial',
  ranged: false,
  damage: '1d8',
  damageType: 'slashing',
  properties: [],
  versatile: '1d10',
};

export default async function run(log: (line: string) => void) {
  const doran = createCharacter({
    id: 'doran',
    abilities: {
      strength: 16,
      dexterity: 14,
      constitution: 14,
      intelligence: 10,
      wisdom: 12,
      charisma: 8,
    },
    classes: [{ name: 'fighter', hitDie: 10, level: 1 }],
  });
  const gear = createGear({
    armor: { id: 'chain-mail', category: 'heavy', base: 16, noisy: true },
    shield: { id: 'shield', bonus: 2 },
    weapons: [longsword],
    training: {
      armor: ['light', 'medium', 'heavy', 'shield'],
      weapons: ['simple', 'martial'],
    },
  });

  const { total, parts } = armorClass(doran, gear);
  log(`AC ${total}: ${parts.map((p) => `${p.label} ${p.value}`).join(' + ')}`);

  const pipeline = d20Pipeline<SheetTest>(loadedRoller([12, 15, 6, 15]));
  const roll = async (test: SheetTest) => {
    const { value } = await pipeline.run(test);
    log(`[${value.rolls.join(', ')}] gives ${value.result?.total}`);
  };

  log('Longsword');
  await roll(weaponAttack(doran, gear, longsword, { difficulty: 13 }));
  const { dice, bonuses, type } = weaponDamage(doran, longsword);
  log(`${formatDice(dice)} + ${bonuses[0].value} ${type}`);

  // The mail is noisy: two d20s, the lower one is kept.
  pipeline.use(gearEffect('doran', gear));
  log('Stealth in chain mail');
  await roll(skillCheck(doran, 'stealth'));

  // Armor off: a new gear, and its effect goes away.
  pipeline.removeBySource(gearSource('doran'));
  const light = createGear({ ...gear, armor: null });
  log(`Without the mail: AC ${armorClass(doran, light).total}`);
  await roll(skillCheck(doran, 'stealth'));
}
