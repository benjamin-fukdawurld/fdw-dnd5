---
title: L'équipement
description: La classe d'armure, les attaques et les dégâts, avec @fdw-dnd5/equipment.
sidebar:
  order: 5
---

`@fdw-dnd5/equipment` prend une [créature](/fdw-dnd5/fr/guides/character/) et son équipement, et donne sa classe d'armure, ses jets d'attaque et les dégâts à lancer. Les armes et les armures sont des objets simples que votre jeu fournit.

## L'équipement d'une créature

```ts
const gear = createGear({
  armor: { id: 'chain-mail', category: 'heavy', base: 16, noisy: true },
  shield: { id: 'shield', bonus: 2 },
  weapons: [longsword],
  training: { armor: ['heavy', 'shield'], weapons: ['simple', 'longsword'] },
});
```

Tout est facultatif. `training.weapons` contient des catégories (`simple`, `martial`) ou des identifiants d'armes. `createGear` lève une erreur sur des dés illisibles.

Un objet magique a un `bonus` ; pour un bouclier, c'est le bonus entier (3 pour un bouclier +1).

## La classe d'armure

`armorClass(creature, gear)` rend le total (`total`) et ce qui le compose (`parts`) :

| Armure        | Classe d'armure                |
| ------------- | ------------------------------ |
| Aucune        | 10 + dextérité                 |
| Légère        | La base + dextérité            |
| Intermédiaire | La base + dextérité, 2 au plus |
| Lourde        | La base                        |

Un bouclier ne compte que s'il est maîtrisé, selon les règles de 2024.

`unarmored` change la première ligne : `{ base: 10, abilities: ['dexterity', 'constitution'] }` pour un barbare, `{ base: 13, abilities: ['dexterity'] }` pour Armure du mage.

## Attaquer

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

`weaponAttack` rend un test de d20, à lancer dans le pipeline de `core`. Il utilise la force, la dextérité pour une arme à distance, et la meilleure des deux pour une arme de finesse. `ability` la remplace : donner la même à `weaponDamage`.

`weaponDamage` rend `{ dice, type, bonuses }`, sans rien lancer : un critique ou un effet peut encore les changer.

Une arme faite pour être lancée, comme la hachette, n'est pas `ranged`. Une morsure ou des griffes ont la propriété `natural` : elles n'occupent pas de main.

## Ce qu'une armure coûte

`gearEffect` est un effet pour le pipeline de d20. Il donne un désavantage :

- à la force et à la dextérité, dans une armure non maîtrisée ;
- à la discrétion, dans une armure bruyante (`noisy`).

```ts
pipeline.use(gearEffect('doran', gear));

// L'armure change : retirer, puis poser de nouveau.
pipeline.removeBySource(gearSource('doran'));
pipeline.use(gearEffect('doran', newGear));
```
