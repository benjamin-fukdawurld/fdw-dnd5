---
title: Créer et faire évoluer un personnage
description: Des caractéristiques au niveau 20, choix par choix, avec @fdw-dnd5/character.
sidebar:
  order: 4.5
---

`createCharacter` prend une fiche déjà remplie. Pour laisser un joueur la remplir, `@fdw-dnd5/character` fait l'inverse : vous gardez les **décisions** dans un `Build`, et `resolveBuild` en tire la fiche, ce qui reste à choisir et ce qui ne va pas.

```ts
import { createBuild, pick, resolveBuild } from '@fdw-dnd5/character';
import { CATALOG } from '@fdw-dnd5/srd/catalog';

let borin = createBuild({
  id: 'borin',
  species: 'dwarf',
  background: 'soldier',
  levels: [{ class: 'fighter' }],
});
borin = pick(borin, 'class/fighter/1/skills', 'survival', 'perception');

const { sheet, missing, choices, issues, complete } = resolveBuild(
  borin,
  CATALOG,
);
```

Un `Build` est une donnée simple : enregistrez-le, et recalculez la fiche au chargement. Les étapes se font dans n'importe quel ordre.

## Quoi afficher

| Champ      | Contenu                                                                                                |
| ---------- | ------------------------------------------------------------------------------------------------------ |
| `missing`  | Les étapes pas encore faites : `abilities`, `species`, `background`, `class`                           |
| `choices`  | Chaque choix, fait ou non : `path`, ses `options`, ce qui est pris (`picked`) et ce qui reste (`left`) |
| `issues`   | Ce qu'il faut corriger : `path`, un `code` à traduire et la valeur refusée, `value`                    |
| `unused`   | Les réponses que plus rien ne demande                                                                  |
| `sheet`    | Le personnage à ce stade ; `null` sans classe ou sans toutes les caractéristiques                      |
| `complete` | Rien ne manque, ne reste à choisir ni à corriger                                                       |

Une réponse peut ouvrir d'autres choix : un don qui augmente une caractéristique demande laquelle. Ils arrivent à la résolution suivante, sous le chemin de la réponse, comme `class/fighter/4/feat/grappler/ability`.

Une réponse refusée ne compte pas, mais les autres du même choix comptent. Si le joueur change d'espèce, les réponses de la première attendent dans `unused` : elles reviennent avec elle.

L'alignement est facultatif : il n'est jamais dans `missing`.

## Les caractéristiques

`abilities` contient les valeurs **avant** les augmentations de l'historique, et la façon de les obtenir :

| `method`         | Ce qui est vérifié                                            |
| ---------------- | ------------------------------------------------------------- |
| `standard-array` | 15, 14, 13, 12, 10 et 8, chacun une fois                      |
| `point-cost`     | De 8 à 15, pour 27 points ; `pointCost(scores)` donne le coût |
| `rolled`         | Les six nombres de `rolls`, que donne `rollScores(roller)`    |
| `free`           | De 1 à 30, pour un jeu qui a sa propre méthode                |

Pour augmenter une caractéristique de 2, la choisir deux fois : `pick(borin, 'background/soldier/abilities', 'strength', 'strength', 'constitution')`.

## Gagner un niveau

Ajouter un niveau au `Build`, dans la même classe ou dans une autre :

```ts
borin = { ...borin, levels: [...borin.levels, { class: 'fighter', roll: 9 }] };
```

- `roll` est le résultat du dé de vie. Sans lui, le niveau prend la valeur fixe.
- Une autre classe demande 13 dans ses caractéristiques principales et dans celles des classes déjà prises. `canMulticlass(sheet.abilities, CATALOG.classes.wizard)` le dit d'avance. Elle donne moins de maîtrises qu'une première classe.
- Avec `experience`, les points doivent suffire pour le niveau. Laisser `null` si le meneur décide des passages de niveau. `levelFor(points)` et `experienceFor(level)` lisent la table.
- Un don est jugé sur ce qu'était le personnage à ce niveau : une valeur atteinte au niveau 8 n'ouvre pas un don au niveau 4.
- `bonusFeats` ajoute les dons offerts par le meneur. Au-delà du niveau 20, `bonusFeatsFor(points)` dit combien.

`levelUp`, dans le [guide des personnages](/fdw-dnd5/fr/guides/character/), sert à une fiche écrite à la main. Il ne propose aucun choix : avec un `Build`, c'est là qu'il faut ajouter le niveau.

## Les sorts

Les lignages de l'elfe, du gnome et du tieffelin donnent des sorts, dont certains aux niveaux 3 et 5. Initié à la magie demande une liste, puis une caractéristique, deux sorts mineurs et un sort de niveau 1. Le sage (`sage`) a déjà la liste du magicien :

```ts
const at = 'background/sage/magic-initiate/spell-list/wizard';
mira = pick(mira, `${at}/spellcasting-ability`, 'intelligence');
mira = pick(mira, `${at}/cantrips`, 'fire-bolt');
mira = pick(mira, `${at}/spell`, 'shield');
```

Les options d'un choix de type `spell` viennent des `spells` du catalogue ; s'il y en a moins que demandé, il en demande moins. Un sort déjà connu de la même origine est refusé, avec `already-known`.

Ils vont dans le `spellcasting` de la fiche, une fois leur caractéristique choisie. `spellUses` dit combien de fois chacun se lance sans emplacement entre deux repos longs ; `combatantOf` en fait des ressources, pour une [incantation](/fdw-dnd5/fr/guides/magic/#lancer-un-sort) avec `free: true`. Les sorts des classes ne se choisissent pas encore ici : ajoutez-les à `spellcasting`.

## La fiche

Une `Sheet` est un `Character`, pour tous les [tests](/fdw-dnd5/fr/guides/character/#les-tests), avec son espèce, ses langues, ses outils, sa vitesse, ses résistances, ses maîtrises d'armes et d'armures (`training`), ses dons (`feats`) et ses traits (`features`).

`combatantOf` la prépare pour un [combat](/fdw-dnd5/fr/guides/combat/) :

```ts
const combatant = combatantOf(sheet, {
  gear: { armor: ARMORS['chain-mail'], weapons: [WEAPONS.longsword] },
  wielded: ['longsword'],
});
```

`raised` retient les caractéristiques que chaque don a augmentées.

`items` et `money` sont ce que le personnage possède au départ, selon les choix nommés `equipment` de son historique et de sa première classe. `createInventory(sheet, ITEMS)` en fait un [inventaire](/fdw-dnd5/fr/guides/inventory/). Dès le niveau 5, `startingMoney(level, roll)` donne l'argent que le meneur peut ajouter, d'après un d10.

Pour que les traits et les dons agissent en combat, donnez aussi `traits: TRAITS` : voir [Les traits et les dons](/fdw-dnd5/fr/guides/traits/).

## Ajouter les siens

Un catalogue est un objet simple. On ajoute une espèce, un historique, une classe ou un don à celui du SRD :

```ts
const catalog: Catalog = {
  ...CATALOG,
  species: {
    ...CATALOG.species,
    catfolk: {
      id: 'catfolk',
      size: 'medium',
      speed: 35,
      senses: { darkvision: 60 },
      features: ['nine-lives'],
      choices: [
        { id: 'instinct', kind: 'skill', from: ['stealth', 'acrobatics'] },
      ],
      levels: { 5: { features: ['pounce'] } },
    },
  },
};
```

Tout donne les mêmes `Grants` : des maîtrises, des sens, une vitesse, des traits, des dons et des choix. Un choix de type `option` donne ses propres `Grants`, qui peuvent contenir d'autres choix. Avec `levels`, une option ou un don donne la suite à un niveau plus haut du personnage.

Pour donner des sorts, remplissez `spells` :

```ts
const gift: Grants = {
  spells: {
    id: 'catfolk',
    ability: 'charisma',
    cantrips: ['sacred-flame'],
    prepared: { invisibility: 1 }, // une utilisation sans emplacement
  },
};
```
