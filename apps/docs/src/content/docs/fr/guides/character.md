---
title: Les personnages
description: La fiche d'une créature, ses niveaux et ses tests, avec @fdw-dnd5/character.
sidebar:
  order: 4
---

`@fdw-dnd5/character` contient la fiche d'une créature et remplit ses tests de d20. Le [pipeline de `core`](/fdw-dnd5/fr/guides/core/) les lance.

## Une créature ou un personnage

Une `Creature` a des caractéristiques, un bonus de maîtrise, des sauvegardes et des compétences. Cela suffit pour un monstre : l'écrire comme un objet simple, d'après son bloc de statistiques.

Un `Character` est une créature avec des classes. `createCharacter` le vérifie et calcule son bonus de maîtrise :

```ts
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
```

Avec plusieurs classes, mettre celle du niveau 1 en premier : elle donne son dé de vie entier.

- `levelUp(mira, { name: 'rogue', hitDie: 8 })` rend le personnage un niveau plus haut. Un nouveau nom ouvre une nouvelle classe.
- `characterLevel(mira)` additionne les niveaux.
- `maxHitPoints(mira)` utilise la valeur fixe des dés de vie. Ajouter soi-même ce qu'un don apporte.

## La taille et les sens

`size` va de `'tiny'` (TP) à `'gargantuan'` (Gig) ; sans elle, une créature est de taille M. `sizeGap(creature, other)` compte de combien de tailles la première dépasse l'autre. `senses` contient la portée de chaque sens, en pieds : `{ darkvision: 60, blindsight: 10 }`.

`jumpDistance(creature, 'long', { running: true })` donne la longueur de son saut, ou sa hauteur avec `'high'`.

Ils agissent dans un [combat](/fdw-dnd5/fr/guides/combat/#se-déplacer).

## Les tests

| Fonction                             | Bonus                                               |
| ------------------------------------ | --------------------------------------------------- |
| `abilityCheck(creature, 'strength')` | La caractéristique                                  |
| `skillCheck(creature, 'stealth')`    | La caractéristique, et la maîtrise une ou deux fois |
| `savingThrow(creature, 'dexterity')` | La caractéristique, et la maîtrise si elle l'a      |

Chacune rend un `SheetTest`, à lancer dans un `d20Pipeline<SheetTest>`. Un dernier argument apporte la situation :

```ts
skillCheck(mira, 'stealth', {
  difficulty: 15,
  advantage: ['darkness'],
  bonuses: [{ label: 'guidance', value: 3 }],
});
```

`skillCheck` accepte aussi `ability`, pour remplacer la caractéristique habituelle : la force pour intimider.

`passiveScore(mira, 'perception')` ne demande aucun jet. Son troisième argument, `'advantage'` ou `'disadvantage'`, vaut 5.

## Un effet sur une seule compétence

Le test garde sa compétence dans `skill`, qui vaut `null` pour les autres :

```ts
pipeline.use({
  source: 'elven cloak',
  order: before(d20Order.roll),
  middleware: async (ctx) => {
    if (ctx.value.creature === 'mira' && ctx.value.skill === 'stealth') {
      ctx.update((test) => {
        test.advantage.push('elven cloak');
      });
    }
    await ctx.next();
  },
});
```
