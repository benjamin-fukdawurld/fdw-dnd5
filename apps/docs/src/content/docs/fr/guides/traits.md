---
title: Les traits et les dons
description: Ce que font en combat les traits d'une espèce et les dons, avec @fdw-dnd5/srd/traits.
sidebar:
  order: 10
---

La fiche d'un personnage n'a que les noms de ses traits (`features`) et de ses dons (`feats`). `@fdw-dnd5/srd/traits` les fait agir en [combat](/fdw-dnd5/fr/guides/combat/).

```ts
import { TRAITS, breathe } from '@fdw-dnd5/srd/traits';

const combat = new Combat(roller, { decide, traits: TRAITS });
const rhaz = combatantOf(sheet, { traits: TRAITS, gear, wielded });
```

`combatantOf` pose sur le combattant les effets de ce qu'il a, et les ressources qui comptent ses utilisations. D'un combat à l'autre, gardez les combattants que rend `afterFight`. Si vous en refaites un depuis sa fiche, donnez-lui les `resources` qui lui restent.

## Ce qui agit tout seul

| Qui                     | Ce qui se passe                                                                                                             |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Nain, elfe              | L'avantage pour éviter ou finir la condition empoisonné (nain) ou charmé (elfe)                                             |
| Gnome                   | L'avantage aux sauvegardes d'intelligence, de sagesse et de charisme                                                        |
| Goliath                 | L'avantage pour s'échapper d'une empoignade                                                                                 |
| Halfelin                | L'avantage contre la condition effrayé ; un 1 sur un d20 est relancé                                                        |
| Halfelin, sur une carte | Traverse l'espace d'une créature plus grande, et se cache derrière elle                                                     |
| Elfe                    | Un [repos long](/fdw-dnd5/fr/guides/rests/) de 4 heures, éveillé                                                            |
| Humain                  | L'inspiration héroïque à la fin d'un repos long                                                                             |
| Vigilant                | Le bonus de maîtrise à l'initiative                                                                                         |
| Lutteur                 | L'avantage pour attaquer qui il empoigne, et qu'il traîne sans surcoût s'il n'est pas plus grand que lui                    |
| Archerie, Défense       | 2 pour attaquer avec une arme à distance ; 1 à la classe d'armure en armure                                                 |
| Armes lourdes           | Un 1 ou un 2 sur un dé de dégâts compte pour 3, avec une arme de corps à corps à deux mains                                 |
| Deux armes              | La caractéristique compte dans les dégâts de l'attaque supplémentaire                                                       |
| Assaut irrésistible     | Ignore la résistance aux dégâts contondants, perforants et tranchants ; sur un 20, ajoute la valeur augmentée par la faveur |
| Esprit nocturne         | En lumière faible ou dans le noir, résiste à tout, sauf aux dégâts psychiques et radiants                                   |

## Ce qui est demandé à `decide`

La `source` de la question est le nom du trait. Rien n'est demandé quand il ne reste aucune utilisation, ou quand cela ne changerait rien.

| `source`                 | Question   | Quand                                                                                                          |
| ------------------------ | ---------- | -------------------------------------------------------------------------------------------------------------- |
| `fires-burn`             | `choice`   | Son attaque blesse quelqu'un : 1d10 dégâts de feu de plus                                                      |
| `frosts-chill`           | `choice`   | De même, avec 1d6 dégâts de froid et 10 pieds de vitesse en moins                                              |
| `hills-tumble`           | `choice`   | De même, sur une créature de taille G au plus : elle tombe à terre                                             |
| `stones-endurance`       | `reaction` | Il subit des dégâts : 1d12 et sa constitution en moins                                                         |
| `storms-thunder`         | `reaction` | Une créature à 60 pieds ou moins le blesse : 1d8 dégâts de tonnerre en retour                                  |
| `relentless-endurance`   | `choice`   | Il tombe à 0 point de vie : 1 à la place                                                                       |
| `resourceful`            | `choice`   | Un humain finit un repos long en ayant déjà l'inspiration héroïque : un autre personnage à qui la donner       |
| `savage-attacker`        | `choice`   | Il touche avec une arme, une fois par tour : le meilleur de deux jets. Demandé avant les dégâts                |
| `grappler`               | `choice`   | Il touche à mains nues avec son action Attaquer, une fois par tour : il empoigne aussi                         |
| `boon-of-combat-prowess` | `choice`   | Il rate, une fois jusqu'à son prochain tour : il touche à la place                                             |
| `boon-of-fate`           | `choice`   | Quelqu'un à 60 pieds ou moins fait un test de d20 : `bonus` pour un échec, `penalty` pour une réussite, de 2d4 |

Un `choice` n'a qu'une option : la créature concernée, sauf pour `resourceful` et `boon-of-fate`. `null` décline.

## Ce que le joueur demande

Ces fonctions sont des actions, comme celles de `Combat` : appelez-les au tour de la créature. Un refus ne change rien.

| Fonction                            | Ce qu'elle fait                                                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `breathe(combat, ctx, id, targets)` | Le souffle d'un drakéide, à la place d'une attaque                                                                                                     |
| `spreadWings(combat, ctx, id)`      | Ses ailes, dès le niveau 5 : il vole aussi vite qu'il marche                                                                                           |
| `senseStone(combat, ctx, id)`       | La perception des vibrations d'un nain. Votre jeu vérifie qu'il est sur de la pierre                                                                   |
| `growLarge(combat, ctx, id)`        | La grande taille d'un goliath, dès le niveau 5 ; `combat.no-room` sur une carte où la place manque                                                     |
| `cloudsJaunt(combat, ctx, id)`      | Paie la téléportation d'un goliath                                                                                                                     |
| `adrenalineRush(combat, ctx, id)`   | Un orc fonce, avec des points de vie temporaires                                                                                                       |
| `blinkSteps(combat, ctx, id)`       | Faveur de voyage dimensionnel : permet une téléportation une fois utilisée l'action Attaquer, dont les autres attaques sont perdues, ou l'action Magie |
| `mergeWithShadows(combat, ctx, id)` | Faveur de l'esprit nocturne : invisible jusqu'à ce qu'il agisse ; `combat.lit` en pleine lumière                                                       |

La plupart prennent une action bonus. Les ailes, la perception des vibrations et la grande taille durent 10 minutes ; le joueur peut y mettre fin avant :

```ts
combat.change(ctx, 'rhaz', (value) => endEffect(value, 'draconic-flight'));
```

### Le souffle

La [carte](/fdw-dnd5/fr/guides/space/#les-zones-deffet) dit qui est dans la zone, un cône de 15 pieds ou une ligne de 30 pieds :

```ts
const cone = { shape: 'cone', length: 15, ...aim(ctx.value, 'rhaz', 'orc') };
const targets = creaturesIn(ctx.value, cone).map(({ id, cover }) => ({
  id,
  situation: coverSituation(cover),
}));
const run = await breathe(combat, ctx, 'rhaz', targets);
```

### Les téléportations

`cloudsJaunt` et `blinkSteps` paient, puis la carte déplace la créature. Dans une même `action`, un endroit impossible rend tout :

```ts
await combat.action(ctx, 'Escapade', async (child) => {
  valueOf(child, await cloudsJaunt(combat, child, 'ana'));
  const options = { within: 30, sight: true };
  valueOf(child, await space.teleport(child, 'ana', { x: 6, y: 2 }, options));
});
```

### Le don Vigilant

Il peut échanger son initiative avec celle d'un allié consentant, avant le premier tour :

```ts
const { state } = await combat.begin(combatants);
const swapped = swapInitiative(state, 'ana', 'bo');
```

## Les ombres

Une [carte](/fdw-dnd5/fr/guides/space/#les-abris-et-la-vue) sait qui est en lumière faible ou dans le noir. Sans elle, votre jeu le dit : `shaded: true` dans `combatantOf`, ou avec `combat.change`.

## Ajouter les siens

Un trait a le nom que lui donne la fiche. Chacune de ses trois parties est facultative :

```ts
const traits: Traits = {
  ...TRAITS,
  'nine-lives': {
    // Toujours sur la créature.
    effect: (sheet) => ({ data: { bonus: sheet.proficiencyBonus } }),
    // Ses utilisations.
    resource: () => ({
      max: 9,
      recovers: [{ on: 'long-rest', amount: 'all' }],
    }),
    // Ce que fait l'effet, moment par moment.
    definition: { onDamageTaken: { apply: async (ctx, effect, combat) => {} } },
  },
};
```

Les moments sont ceux des [effets](/fdw-dnd5/fr/guides/combat/#les-effets).

## Les sorts

La Faveur de rappel de sort agit pendant [l'incantation](/fdw-dnd5/fr/guides/magic/#lancer-un-sort) : avec un emplacement de niveau 1 à 4, un d4 qui donne ce niveau épargne l'emplacement. Les sorts d'un lignage et d'Initié à la magie sont dans le [`spellcasting`](/fdw-dnd5/fr/guides/creation/#les-sorts) de la fiche.
