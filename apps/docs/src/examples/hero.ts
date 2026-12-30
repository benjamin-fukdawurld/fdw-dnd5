import {
  createBuild,
  maxHitPoints,
  pick,
  resolveBuild,
  type Build,
} from '@fdw-dnd5/character';
import { combatantOf } from '@fdw-dnd5/combat';
import { ARMORS } from '@fdw-dnd5/srd/armors';
import { CATALOG } from '@fdw-dnd5/srd/catalog';

export default async function run(log: (line: string) => void) {
  // What is still open, and what is wrong.
  const show = (build: Build) => {
    const { choices, issues, complete } = resolveBuild(build, CATALOG);
    for (const { path, left } of choices) {
      if (left > 0) log(`${path}: ${left} to pick`);
    }
    for (const { path, code, value } of issues) {
      log(`${path}: ${value} is ${code}`);
    }
    if (complete) log('Complete');
  };

  let borin = createBuild({
    id: 'borin',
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
    species: 'dwarf',
    background: 'soldier',
    levels: [{ class: 'fighter' }],
  });
  show(borin);

  // One answer after the other. The soldier already knows athletics.
  borin = pick(borin, 'common/languages', 'dwarvish', 'giant');
  borin = pick(
    borin,
    'background/soldier/abilities',
    ...['strength', 'strength', 'constitution'],
  );
  borin = pick(borin, 'background/soldier/gaming-set', 'dice');
  borin = pick(borin, 'class/fighter/1/fighting-style', 'defense');
  borin = pick(borin, 'class/fighter/1/skills', 'athletics', 'perception');
  borin = pick(borin, 'background/soldier/equipment', 'a');
  borin = pick(borin, 'class/fighter/1/equipment', 'a');
  log('---');
  show(borin);
  borin = pick(borin, 'class/fighter/1/skills', 'survival', 'perception');
  log('---');
  show(borin);

  // Three levels later: the second hit die was rolled, and there is a feat.
  borin = {
    ...borin,
    levels: [
      ...borin.levels,
      { class: 'fighter', roll: 9 },
      { class: 'fighter' },
      { class: 'fighter' },
    ],
  };
  log('---');
  show(borin);
  borin = pick(borin, 'class/fighter/4/feat', 'grappler');
  borin = pick(borin, 'class/fighter/4/feat/grappler/ability', 'strength');

  // `null` only without a class or all the scores.
  const { sheet } = resolveBuild(borin, CATALOG);
  if (sheet) {
    const { strength } = sheet.abilities;
    log(`Strength ${strength}, ${maxHitPoints(sheet)} hit points`);
    log(sheet.feats.join(', '));

    // Ready for a fight.
    const { defenses, gear } = combatantOf(sheet, {
      gear: { armor: ARMORS['chain-mail'] },
    });
    log(`Resists ${defenses.resistances}, wears ${gear.armor?.id}`);
  }
}
