---
title: Caractéristiques et tests de d20
description: Les modificateurs, le bonus de maîtrise et le test de d20 de @fdw-dnd5/core.
sidebar:
  order: 3
---

`@fdw-dnd5/core` contient ce que tous les domaines des règles partagent : les six caractéristiques, le bonus de maîtrise, et le test de d20 derrière chaque test de caractéristique, jet de sauvegarde et attaque.

Il s'appuie sur les [pipelines](https://github.com/benjamin-fukdawurld/fdw-kit/blob/main/apps/docs/src/content/docs/fr/guides/pipeline.md) de `fdw-kit` et les [dés](https://github.com/benjamin-fukdawurld/fdw-tgk/blob/main/apps/docs/src/content/docs/fr/guides/dice.md) de `fdw-tgk`.

## Caractéristiques et maîtrise

```ts
abilityModifier(16); // 3
proficiencyBonus(5); // 3
```

Les valeurs et les niveaux vont de 1 à 30 ; le reste lève une erreur. `proficiencyBonus` accepte aussi un facteur de puissance ; en dessous de 1, donner 1.

## Un test de d20

```ts
import { createD20Test, d20Pipeline } from '@fdw-dnd5/core';
import { randomRoller } from '@fdw-tgk/dice';

const pipeline = d20Pipeline(randomRoller());

const { value } = await pipeline.run(
  createD20Test({
    kind: 'save',
    creature: 'knight',
    ability: 'dexterity',
    difficulty: 15,
    bonuses: [{ label: 'dexterity', value: 1 }],
  }),
);
value.result; // { success, critical, natural, total }
```

- `kind` vaut `check` (test de caractéristique), `save` (sauvegarde) ou `attack`. Seule l'attaque a des règles à part : un 1 naturel rate, un 20 naturel touche et il est critique.
- `difficulty` est le DD, ou la classe d'armure. Sans elle, il n'y a rien à battre : `success` vaut `null` et seul `total` compte, comme pour l'initiative.
- `ability` nomme la caractéristique, sans ajouter son modificateur : donner chaque bonus soi-même.

## Placer un effet

Un effet est un middleware. Le test a deux étapes, `d20Order.roll` et `d20Order.resolve` :

| Où                         | Pour quoi faire                          | Exemples                        |
| -------------------------- | ---------------------------------------- | ------------------------------- |
| `before(d20Order.roll)`    | Donner un avantage, un bonus, un malus   | Bénédiction, être empoisonné    |
| `before(d20Order.resolve)` | Réagir au d20, pas encore à son résultat | Bouclier, Résistance légendaire |
| `after(d20Order.resolve)`  | Réagir au résultat                       | Une contre-attaque              |

```ts
pipeline.use({
  label: 'Poisoned',
  source: 'poison',
  order: before(d20Order.roll),
  middleware: async (ctx) => {
    if (ctx.value.kind !== 'save') {
      ctx.update((test) => {
        test.disadvantage.push('poisoned');
      });
    }
    await ctx.next();
  },
});
```

Avant que le résultat soit posé, `resolveD20(ctx.value)` dit ce qu'il serait.

## Ce qu'un effet peut changer

- **`advantage`, `disadvantage`** : des listes de sources. Un de chaque s'annulent, quel que soit leur nombre. À poser avant le jet : ensuite, aucun second d20 n'est lancé.
- **`bonuses`** : des nombres entiers, avec un nom. Lancer un dé de bonus dans l'effet et ajouter ce qu'il donne.
- **`difficulty`** : Bouclier y ajoute 5.
- **`rolls`** : remplacer un d20 pour le relancer.
- **`automatic`** : `'success'` ou `'failure'` décide du test. Posé avant le jet, aucun d20 n'est lancé.
- **`criticalFrom`** : 19 pour une plage critique plus large. Un 19 doit encore toucher.

Un effet qui empêche le test le refuse avec `ctx.refuse`. S'il omet seulement `next()`, `result` reste à `null`.

## Ajouter ses propres champs

Les effets ont souvent besoin de plus que le test, comme la cible ou sa distance. Il suffit de l'étendre :

```ts
interface Attack extends D20Test {
  target: string;
  distance: number;
}

const pipeline = d20Pipeline<Attack>(roller);
```

Un second paramètre de type liste les refus, comme pour tout pipeline.
