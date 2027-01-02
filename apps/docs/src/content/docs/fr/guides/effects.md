---
title: Les effets
description: Ce qui dure sur une créature, ce qu'elle dépense et ce qu'elle décide, avec @fdw-dnd5/effects.
sidebar:
  order: 6
---

`@fdw-dnd5/effects` tient ce qui dure sur une créature : un sort, une condition, une capacité. Un effet est une simple donnée : il se sauvegarde avec la partie, et se défait avec une action refusée. [`@fdw-dnd5/combat`](/fdw-dnd5/fr/guides/combat/) le fait agir en combat.

## Un effet

```ts
const holdPerson = createEffect({
  id: 'hold-person',
  source: 'mira',
  until: lasting({ amount: 1, unit: 'minute' }),
  conditions: ['paralyzed'],
  save: { ability: 'wisdom', difficulty: 13, phase: 'end' },
});
```

Seul `id` est obligatoire.

| Champ        | Rôle                                                                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `source`     | L'identifiant d'une créature, ou un nom                                                                                                    |
| `until`      | Quand il finit ; `null` : quand on le retire                                                                                               |
| `endsOn`     | Les événements qui y mettent fin plus tôt                                                                                                  |
| `save`       | Un jet de sauvegarde refait à chaque tour, qui y met fin                                                                                   |
| `conditions` | Ce que le porteur subit tant qu'il dure                                                                                                    |
| `modifiers`  | Ce qu'il change chez le porteur, voir plus bas                                                                                             |
| `potency`    | De deux effets du même nom, le plus haut compte                                                                                            |
| `heldBy`     | Qui se [concentre](/fdw-dnd5/fr/guides/magic/#la-concentration) dessus ; il finit avec la concentration                                    |
| `level`      | Celui du sort qui l'a posé, 0 pour un sort mineur : ce que regarde [Dissipation de la magie](/fdw-dnd5/fr/guides/magic/#dissiper-la-magie) |
| `leaves`     | L'effet qui tombe sur le porteur quand il finit, jusqu'à la fin de son prochain tour                                                       |
| `data`       | Pour sa définition : le dé d'une capacité, un type choisi… ; `used` revient à `false` à chaque tour                                        |

Beaucoup d'effets n'ont besoin de rien d'autre. Celui qui change des jets a aussi une [définition](/fdw-dnd5/fr/guides/combat/#les-effets), enregistrée une fois sous son `id`. Un effet dont le nom n'a pas de définition ne fait que ce que disent ses données : vérifiez l'orthographe.

## Ce qu'il change chez le porteur

| `modifiers`                                     | Ce qui change                                                                                                             |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `armorClass`, `speed`                           | S'ajoutent à la classe d'armure et à la vitesse                                                                           |
| `armored`                                       | S'ajoute à la classe d'armure, en armure seulement                                                                        |
| `size`                                          | La taille                                                                                                                 |
| `senses`, `speeds`                              | Les sens et les autres vitesses ; le plus haut compte. `{ fly: 'walk' }` : aussi vite qu'à pied                           |
| `pierces`                                       | Les types de dégâts dont il ignore la résistance                                                                          |
| `dragsFreely`                                   | Traîne sans surcoût qui n'est pas plus grand que lui                                                                      |
| `nimble`, `hidesBehind`                         | Sur une [carte](/fdw-dnd5/fr/guides/space/) : traverse l'espace d'une créature plus grande, se cache derrière             |
| `halvesSpeed`, `stops`                          | La moitié de la vitesse une fois le reste compté, ou plus aucune                                                          |
| `exhaustion`                                    | Les niveaux d'épuisement que rien ne retire tant qu'il dure                                                               |
| `wounds`                                        | Les points de vie perdus qu'aucun soin ne rend tant qu'il dure                                                            |
| `sleepless`, `restless`                         | Des [repos](/fdw-dnd5/fr/guides/rests/#ce-qui-change-un-repos) plus courts, ou gâchés                                     |
| `suppresses`                                    | Les noms des effets qui ne font rien tant qu'il dure                                                                      |
| `quells`                                        | Aucune magie n'agit sur son porteur : les effets qui ont un `level` ne font rien tant qu'il dure                          |
| `outlives`                                      | Il finit à la place d'une mort qui ne prend pas de points de vie                                                          |
| `mute`                                          | Ne peut pas parler, ni lancer un sort qui a des paroles                                                                   |
| `armorBase`, `armorMinimum`                     | Une classe d'armure sans armure, avant la dextérité, et la plus basse possible                                            |
| `grows`                                         | De combien de tailles il grandit, ou rapetisse en dessous de 0                                                            |
| `onlySpeeds`, `hovers`, `doublesSpeed`          | Ses seules façons de se déplacer ; il ne tombe jamais ; deux fois plus vite                                               |
| `leaps`, `floats`                               | Une fois par tour, un long saut pour quelques pieds ; la prochaine chute ne blesse pas                                    |
| `maximum`, `unhealing`                          | S'ajoute aux points de vie maximum ; rien ne le soigne                                                                    |
| `resists`, `resistsAll`, `immune`, `vulnerable` | Les types de dégâts auxquels il résiste, tous, ceux qui ne lui font rien, ou ceux qui le blessent deux fois plus          |
| `wards`, `wardsFrom`, `voids`                   | Les conditions qu'il ne peut pas subir, de quiconque ou de certaines créatures ; celles qui ne font rien pendant ce temps |
| `denies`                                        | Ce qu'il ne peut pas faire : `action`, `bonusAction`, `reaction`, `opportunity`, `attack`, `shoot`, `cast`, `magic`       |
| `oneAction`, `oneAttack`                        | Une action ou une action bonus, pas les deux ; une seule attaque                                                          |
| `pinned`                                        | Il ne se relève pas                                                                                                       |
| `fumbles`                                       | Les chances sur 100 qu'un sort avec des gestes échoue                                                                     |
| `seesInvisible`, `sheds`                        | Il voit l'invisible ; il éclaire autour de lui                                                                            |
| `unhindered`                                    | Aucun terrain difficile ne le ralentit, et la magie ne peut ni le ralentir, ni le paralyser, ni l'entraver                |
| `away`                                          | Sur un autre plan, hors d'atteinte ; `'alone'`, même de ceux qui sont ailleurs aussi                                      |
| `recallsSlots`                                  | Le plus haut emplacement qu'une incantation peut épargner                                                                 |

## Deux effets du même nom

Ils ne s'ajoutent pas. `applyingEffects(effects)` donne ceux qui comptent : le plus fort de chaque nom, ou le dernier à égalité. Les autres restent, et prennent le relais quand il finit. Le même effet venu de la même source est remplacé.

Une définition avec `bySource: true` laisse à chaque source le sien, comme une marque qui n'aide que celui qui l'a posée.

## La durée

`lasting` compte en secondes. Un combat compte en tours : `begin` et `Combat.apply` convertissent, et `afterFight` fait l'inverse. Un round dure 6 secondes ; ce qui est ainsi compté en tours finit au début d'un tour.

`until` accepte aussi un moment du combat, comme « jusqu'à la fin de son prochain tour » : `{ id: 'orc', round: 3, phase: 'end' }`.

Hors d'un combat, `elapseEffects(effects, seconds)` fait passer le temps, et `endEffectsOn(effects, 'long-rest')` met fin à ce qu'un événement termine ; [`Combat.happen`](/fdw-dnd5/fr/guides/gear/#hors-dun-combat) fait aussi agir les effets à ce moment. Un repos long vaut aussi un repos court. Un combat annonce lui-même aux porteurs `attacks`, `acts` (toute autre action), `incapacitated`, `deals-damage`, `takes-damage` et `targeted` (un jet d'attaque contre lui) ; `affects` vient quand il fait quelque chose à quelqu'un d'autre ; une incantation y ajoute `casts`, `cast` une fois finie, et `speaks` si le sort a des paroles.

## Les ressources

Ce qu'une créature peut dépenser, par nom :

```ts
const resources = {
  'second-wind': createResource({
    max: 2,
    recovers: [
      { on: 'short-rest', amount: 1 },
      { on: 'long-rest', amount: 'all' },
    ],
  }),
  // Recharge 5–6
  'fire-breath': createResource({
    max: 1,
    recovers: [{ on: 'turn-start', amount: 'all', recharge: 5 }],
  }),
};
```

`spendResource` lève une erreur s'il n'y en a pas assez ; `resourceLeft` dit ce qui reste. `recoverResources(resources, event, roller)` rend ce qu'un événement rend ; `amount` peut être des dés, comme `1d6+4`.

Un combat rend de lui-même ce qui revient à `initiative`, à `turn-start` (le début de son tour) et à `each-turn` (le début de tout tour, pour ce qui sert une fois par tour).

`inspire(resources)` donne l'inspiration héroïque, qui est aussi une ressource. En combat, qui la détient se voit proposer de relancer un dé de ses tests et de ses dégâts.

## Les décisions

Les règles ont parfois besoin d'une réponse : utiliser cette réaction, relancer quel dé, choisir quelle cible. Le jeu donne une fonction, qui peut prendre son temps :

```ts
const decide: Decide = async (kind, question, signal) => {
  // 'reaction' → true, 'reroll' → le rang d'un dé, 'choice' → les options
  return show(kind, question, signal); // null décline
};
const combat = new Combat(roller, { decide });
```

Sans elle, tout ce qui est facultatif est décliné. Une réponse qui n'était pas proposée lève une erreur. Pour les tests, `scriptedDecisions` donne des réponses écrites d'avance.
