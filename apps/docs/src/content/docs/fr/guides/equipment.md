---
title: L'équipement
description: La classe d'armure, les attaques et les dégâts, avec @fdw-dnd5/equipment.
sidebar:
  order: 5
---

`@fdw-dnd5/equipment` prend une [créature](/fdw-dnd5/fr/guides/character/) et son équipement, et donne sa classe d'armure, ses jets d'attaque et les dégâts à lancer. Les armes et les armures sont des objets simples : celles du SRD sont dans [`srd`](/fdw-dnd5/fr/guides/srd/), et votre jeu peut ajouter les siennes.

## L'équipement d'une créature

```ts
const gear = createGear({
  armor: { id: 'chain-mail', category: 'heavy', base: 16, noisy: true },
  shield: { id: 'shield', bonus: 2 },
  weapons: [longsword],
  training: { armor: ['heavy', 'shield'], weapons: ['simple', 'longsword'] },
});
```

Tout est facultatif. `training.weapons` contient des catégories (`simple`, `martial`) ou des identifiants d'armes. `training.masteries` contient les identifiants des armes dont la créature utilise la botte. `createGear` lève une erreur sur des dés illisibles.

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

Une arme faite pour être lancée, comme la hachette, n'est pas `ranged`. Une morsure ou des griffes ont la propriété `natural` : elles n'occupent pas de main. La lance d'arçon a la propriété `mounted` : une main suffit sur une monture.

- **Des dégâts fixes**, comme `1` pour une sarbacane, ne lancent aucun dé et n'ajoutent pas de caractéristique.
- **Une arme lourde** (`heavy`) donne un désavantage à moins de 13 en force, ou en dextérité si elle est à distance.
- **`UNARMED_STRIKE`** est l'arme de ceux qui n'en ont pas : 1 dégât plus la force, toujours avec la maîtrise.
- **`improvisedWeapon('chair', 'bludgeoning')`** donne un objet avec lequel frapper ou à lancer : 1d4, sans la maîtrise, sauf si `training.weapons` contient `improvised`.
- **`extra: true`**, donné à `weaponDamage`, laisse la caractéristique de côté sauf si elle est négative, comme pour une seconde arme légère.

`ammunition` nomme l'objet que tire une arme : un arc court et un arc long partagent leurs flèches. Ce qu'une créature possède en plus va dans un [inventaire](/fdw-dnd5/fr/guides/inventory/).

`light`, `loading` et la botte (`mastery`) d'une arme agissent dans un [combat](/fdw-dnd5/fr/guides/combat/#attaquer).

## Ce qu'une armure coûte

`gearEffect` est un effet pour le pipeline de d20. Il donne un désavantage :

- à la force et à la dextérité, dans une armure non maîtrisée ;
- à la discrétion, dans une armure bruyante (`noisy`).

Une armure qui a une `strength` retire aussi 10 pieds de vitesse à un porteur plus faible : `armorBurden(creature, gear)`. En combat, `combat` en tient compte.

```ts
pipeline.use(gearEffect('doran', gear));

// L'armure change : retirer, puis poser de nouveau.
pipeline.removeBySource(gearSource('doran'));
pipeline.use(gearEffect('doran', newGear));
```
