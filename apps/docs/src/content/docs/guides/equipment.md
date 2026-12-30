---
title: Equipment
description: Armor class, weapon attacks and damage, with @fdw-dnd5/equipment.
sidebar:
  order: 5
---

`@fdw-dnd5/equipment` takes a [creature](/fdw-dnd5/guides/character/) and its gear, and gives its armor class, its attack rolls and the damage to roll. Weapons and armors are plain objects: those of the SRD are in [`srd`](/fdw-dnd5/guides/srd/), and your game may add its own.

## The gear

```ts
const gear = createGear({
  armor: { id: 'chain-mail', category: 'heavy', base: 16, noisy: true },
  shield: { id: 'shield', bonus: 2 },
  weapons: [longsword],
  training: { armor: ['heavy', 'shield'], weapons: ['simple', 'longsword'] },
});
```

Everything is optional. `training.weapons` holds categories (`simple`, `martial`) or ids of weapons. `training.masteries` holds the ids of the weapons whose mastery the creature uses. `createGear` throws on dice it cannot read.

A magic item has a `bonus`; for a shield, it is the whole bonus (3 for a +1 shield).

## The armor class

`armorClass(creature, gear)` returns the `total` and its `parts`:

| Armor  | Armor class                   |
| ------ | ----------------------------- |
| None   | 10 + dexterity                |
| Light  | The base + dexterity          |
| Medium | The base + dexterity, up to 2 |
| Heavy  | The base                      |

A shield counts only with the training, as in the 2024 rules.

`unarmored` changes the first line: `{ base: 10, abilities: ['dexterity', 'constitution'] }` for a barbarian, `{ base: 13, abilities: ['dexterity'] }` for Mage Armor.

## Attack

```ts
const longsword: Weapon = {
  id: 'longsword',
  category: 'martial',
  ranged: false,
  damage: '1d8',
  damageType: 'slashing',
  properties: [],
  versatile: '1d10',
};

const attack = weaponAttack(doran, gear, longsword, { difficulty: 13 });
const damage = weaponDamage(doran, longsword, { twoHands: true });
```

`weaponAttack` returns a d20 test, to run in the pipeline of `core`. It uses strength, dexterity for a ranged weapon, and the better of the two for a finesse weapon. `ability` replaces it: give the same one to `weaponDamage`.

`weaponDamage` returns `{ dice, type, bonuses }`, not rolled: a critical hit or an effect may still change it.

A weapon made to be thrown, such as a handaxe, is not `ranged`. A bite or claws have the `natural` property: they take no hand. A lance has the `mounted` property: one hand is enough when riding.

- **A fixed damage**, such as `1` for a blowgun, is rolled by no die and takes no ability.
- **A `heavy` weapon** gives disadvantage below 13 in strength, or in dexterity for a ranged one.
- **`UNARMED_STRIKE`** is the weapon of those who have none: 1 damage plus strength, always with the proficiency.
- **`improvisedWeapon('chair', 'bludgeoning')`** gives an object to hit with or to throw: 1d4, without the proficiency unless `training.weapons` holds `improvised`.
- **`extra: true`**, given to `weaponDamage`, leaves the ability out unless it is negative, as for a second light weapon.

`ammunition` names the item that a weapon shoots: a shortbow and a longbow share their arrows. What a creature owns beyond its gear goes in an [inventory](/fdw-dnd5/guides/inventory/).

`light`, `loading` and the `mastery` of a weapon act in a [fight](/fdw-dnd5/guides/combat/#attack).

## What an armor costs

`gearEffect` is an effect for the d20 pipeline. It gives disadvantage:

- on strength and dexterity, in an armor without the training;
- on stealth, in a `noisy` armor.

An armor with a `strength` also takes 10 feet of speed from a weaker wearer: `armorBurden(creature, gear)`. In a fight, `combat` counts it.

```ts
pipeline.use(gearEffect('doran', gear));

// The armor changes: remove, then register again.
pipeline.removeBySource(gearSource('doran'));
pipeline.use(gearEffect('doran', newGear));
```
