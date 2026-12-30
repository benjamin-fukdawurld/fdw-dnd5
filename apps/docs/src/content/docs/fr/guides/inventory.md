---
title: L'inventaire
description: Ce qu'une créature possède, son poids et son prix, avec @fdw-dnd5/equipment.
sidebar:
  order: 5.5
---

`@fdw-dnd5/equipment` tient aussi ce qu'une créature possède : ses pièces, ses sacs et leur contenu. Un `Inventory` est un objet simple, à part de l'[équipement](/fdw-dnd5/fr/guides/equipment/) porté et tenu en combat. Chaque fonction rend un nouvel inventaire, et lève une erreur sur ce qui est impossible.

```ts
import { addItem, buy, createInventory } from '@fdw-dnd5/equipment';
import { ITEMS } from '@fdw-dnd5/srd/items';

let bag = createInventory(sheet, ITEMS); // ce qu'a un nouveau personnage
bag = buy(bag, ITEMS, 'rope');
bag = addItem(bag, ITEMS, 'torch', 5, 'backpack');
```

L'inventaire ne contient que des identifiants. Leur sens est dans les objets donnés avec lui : `ITEMS`, ceux du [SRD](/fdw-dnd5/fr/guides/srd/), ou les vôtres.

## Les objets

```ts
const items: Items = {
  ...ITEMS,
  ruby: {
    id: 'ruby',
    category: 'gear',
    cost: 5000,
    weight: 0,
    valuable: true,
  },
};
```

`cost` est en pièces de cuivre, comme tous les montants, et `weight` en livres. Les deux valent pour un lot entier (`bundle`) : 20 flèches coûtent 1 po et pèsent 1 livre.

## Les sacs

Les mêmes objets au même endroit forment une seule pile. Un contenant est toujours seul, sous sa propre clé : `backpack`, puis `backpack-2`.

| Fonction                               | Rôle                                                                  |
| -------------------------------------- | --------------------------------------------------------------------- |
| `addItem`, `removeItem`                | Trouve un objet, le consomme                                          |
| `moveItem(bag, items, key, container)` | Met une pile dans un contenant, ou hors de tout contenant avec `null` |
| `transfer(from, to, items, key)`       | Donne une pile à un ami, à une monture ou au sol                      |
| `unpack(bag, items, key)`              | Ouvre un paquetage : son contenu va dans son sac tant qu'il y tient   |
| `roomFor(bag, items, item, container)` | Combien y tiennent encore                                             |
| `stacksIn`, `findStack`, `countOf`     | Lit l'inventaire                                                      |
| `stackWeight`, `inventoryWeight`       | Le poids, en livres, contenu et pièces compris                        |

Un sac se déplace avec son contenu. Un sac à dos s'arrête à 30 livres, un carquois ne prend que 20 flèches. Aucun objet n'a de volume : savoir si une échelle tient dans un coffre revient à votre jeu, qui peut lire `holds.cubicFeet` et `holds.pints`.

## L'argent

Une `Purse` compte les pièces : cuivre (`cp`), argent (`sp`), électrum (`ep`), or (`gp`) et platine (`pp`).

- `pay(purse, amount)` donne les petites pièces d'abord, et prend la monnaie.
- `buy` ne vend que des lots entiers. `sell` rend la moitié du prix, ou tout pour un objet précieux (`valuable`).
- `toCoins(1234)` fait 12 po, 3 pa et 4 pc. `purseValue(purse)` fait l'inverse.

## Le poids

```ts
const load = inventoryLoad(creature, bag, ITEMS); // 'free', 'overloaded' ou 'stuck'
```

`carryingCapacity(creature)` dépend de sa force et de sa taille ; un goliath compte pour une taille de plus. Au-delà, la vitesse est de 5 pieds au plus ; au-delà du double, rien ne bouge. En [combat](/fdw-dnd5/fr/guides/combat/), mettre `overloaded: true` sur la créature.

`teamCapacity(540, 540)` est ce que tirent deux chevaux de trait, véhicule compris.

## L'armure

`changeMinutes(from, to)` dit combien de temps il faut pour passer d'une armure à une autre, ou à aucune avec `null`. Un bouclier prend une action : `combat.changeShield`.

Une armure peut exiger une force (`strength`). Sans elle, son porteur perd 10 pieds de vitesse, ce dont `combat` tient compte.

## Fabriquer

```ts
const { tools, materials, hours } = craftingOf(ITEMS['plate-armor'], 2);
const made = craft(bag, ITEMS, 'plate-armor', [bryn, joss]);
```

Tous doivent maîtriser un même outil, qui doit être dans l'inventaire de qui paie. Les matériaux coûtent la moitié du prix, et chaque tranche de 10 po prend un jour de 8 heures, partagé entre ceux qui travaillent. `craft` paie et ajoute l'objet ; le temps revient à votre jeu.

## Les munitions

```ts
const archer = combatantOf(sheet, {
  gear,
  ammunition: ammunitionOf(bag, ITEMS),
});

// Après le combat ; `recover` prend une minute, et en retrouve la moitié.
bag = settleAmmunition(bag, ITEMS, archer.ammunition, { recover: true });
```

Prenez `ammunition` dans l'état à la fin du combat.

Ce que font les potions, les fioles et les cordes est dans le [guide du matériel](/fdw-dnd5/fr/guides/gear/).
