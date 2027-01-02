# `@fdw-dnd5/effects`

Statut : implémenté le 29 décembre 2026 (lot 4), complété le 30 décembre 2026 par ce que changent les traits et les dons (lot 7), puis par ce que demandent le matériel et les maladies (lot 8, étape 2) et les repos (étape 3). Le lot 9 y ajoute `heldBy`, `mute` et trois événements (étape 1), puis `level` (étape 3) ; le lot 10, étape 1, les modificateurs et le `leaves` que demandent les sorts, l'étape 2 (le 31 décembre 2026) ceux des niveaux 4 à 6, et l'étape 3 (le 1er janvier 2027) ceux des niveaux 7 à 9.

Le socle de tout ce qui dure : les effets actifs, les conditions, les durées, les ressources, et les décisions que les règles demandent au jeu. [`combat`](combat.md) les fait agir.

**Hors périmètre** : les repos eux-mêmes ([`combat`](combat.md)), la concentration elle-même ([`combat`](combat.md)), les effets posés sur un lieu plutôt que sur une créature (lot 9, étape 2), l'horloge d'une aventure (lot 14).

## L'API

```ts
interface ActiveEffect {
  id: string; // le nom de l'effet dans les règles
  source: string | null;
  until: { id; round; phase } | { seconds: number } | null;
  endsOn: string[]; // 'attacks', 'takes-damage', 'long-rest'…
  save: { ability; difficulty; phase } | null;
  potency: number;
  conditions: Condition[];
  modifiers: {
    armorClass?;
    armored?;
    speed?; // s'ajoutent
    size?;
    senses?;
    speeds?;
    nimble?;
    hidesBehind?;
    dragsFreely?;
    pierces?;
    halvesSpeed?;
    stops?;
    exhaustion?; // les niveaux et les points de vie que rien ne rend
    wounds?;
    sleepless?; // un repos long plus court, éveillé
    restless?; // des repos gâchés, tant qu'il est épuisé
    suppresses?: string[];
    // … et ceux des sorts : `denies`, `wards`, `resists`, `leaps`, `away`…
  };
  leaves?: { id; conditions?; modifiers? }; // ce qui vient quand il finit
  data: Record<string, Scalar | Scalar[]>;
}

(createEffect, addEffect, removeEffect, applyingEffects, activeEffects);
(isMagical, isQuelled);
(sumModifiers, modifiersOf);
(expireEffects, elapseEffects, endEffectsOn, effectsInTurns, effectsInTime);
(conditionsOf, hasCondition, isIncapacitated);
(lasting, inSeconds, toTurns, toTime);
(createResource, spendResource, resourceLeft, recoverResources, inspire);

type Decide = (
  kind: 'reaction' | 'reroll' | 'choice',
  question,
  signal?,
) => answer | null;
(ask, declineAll, scriptedDecisions);

function effectMiddleware(
  { id, bySource },
  { order, read, apply },
): MiddlewareConfig;
```

## Les décisions

- **Un effet vit sur la créature qui le porte**, et non dans une liste de l'état. Les fonctions pures de `combat` (la vitesse, la classe d'armure) le lisent donc sans rien d'autre, et un jet emporte l'état de ses deux créatures comme avant.
- **Les données dans l'état, le comportement dans une définition.** L'état ne garde que le nom de l'effet. La définition s'enregistre une fois, pour tous les porteurs : rien à poser ni à retirer quand un effet commence ou finit, et un tour refusé défait l'effet comme le reste.
- **Une condition est un effet qui porte son nom.** Une seule liste, une seule gestion des durées. Un sort qui paralyse porte la condition lui-même : elle finit avec lui.
- **Un effet de même nom ne s'ajoute pas**, mais il reste dans la liste : il prend le relais si le plus fort finit avant lui. Les conditions, elles, comptent de toutes les sources : il faut savoir qui effraie, qui empoigne.
- **Deux façons de compter le temps, jamais mélangées.** En combat, un moment précis (un tour, un round) : le journal ne change pas à chaque tour. Hors combat, des secondes. La conversion se fait à l'entrée et à la sortie ; les mélanger plante.
- **Une durée convertie finit au début du tour où l'effet a commencé.** Une minute donne donc dix tours entiers à chacun.
- **Un repos long vaut un repos court**, pour les effets comme pour les ressources.
- **La recharge d'un monstre** (« 5–6 ») est une récupération au début du tour, avec un d6. Aucun dé n'est lancé pour une ressource pleine.
- **Trois sortes de questions suffisent** : une réaction, un dé à relancer, un choix parmi des options. La liste est fermée, pour qu'une interface puisse toutes les traiter. `null` décline toujours ; une réponse qui n'était pas proposée plante.
- **Une réaction peut nommer sa cible** (`target`), pour qu'une interface dise contre qui : une attaque d'opportunité le fait.
- **Un nom sans définition n'est pas une erreur** : beaucoup d'effets ne sont que des données. Une faute de frappe passe donc inaperçue ; les catalogues de `srd` le vérifieront.
- **Ce qui se lit sans dés ni pipeline est un `modifier`** : la taille, les sens, les vitesses, le droit de passer ou de se cacher. Les fonctions pures de `combat` et de `space` n'ont pas à connaître le nom d'un trait.
- **Un sens ou une vitesse ne s'ajoute pas** : le plus haut compte, celui de la créature compris. `'walk'` suit la vitesse de marche, même quand elle change.
- **`acts` et `attacks` sont deux événements** : une attaque garde l'avantage de l'effet qu'elle termine.
- **`effects` dépend de `character`**, pour les types de la taille et des sens.
- **Un effet suspendu reste dans la liste** (`suppresses`), sa durée continue, et il reprend si l'autre finit avant. C'est l'onguent contre la pourriture oculaire.
- **Ce que rien ne guérit tant qu'un effet dure est un `modifier`** (`exhaustion`, `wounds`) : la créature garde son compte ordinaire, et l'effet dit seulement jusqu'où il ne peut pas redescendre.
- **`level` est le niveau du sort qui a posé l'effet**, 0 pour un sort mineur. Sans lui, l'effet n'est pas un sort, et rien ne le dissipe.
- **Ce qu'un sort courant change est un `modifier`**, et non une définition : une résistance, une vitesse, une action refusée. Le jeu peut le lire avant d'agir, pour griser un bouton, et un sort de plus ne demande pas de code.
- **`denies` nomme ce qui est refusé**, dans une seule liste : le refus, `combat.prevented`, dit toujours quel effet en est la cause.
- **`wards` et `voids` diffèrent** : le premier empêche une condition, le second la laisse venir mais la rend inopérante tant qu'il dure.
- **`data.used` revient à `false` à chaque tour**, pour ce qui sert une fois par tour : aucune horloge à tenir dans une définition.
- **`unhindered` lit d'où vient une condition** : Liberté de mouvement n'arrête que ce que la magie fait. Un effet qui a un `level` est un sort ; une empoignade n'en a pas.
- **`away: 'alone'`** sépare qui est dans un labyrinthe de qui est dans le plan éthéré : le premier ne rencontre personne.
- **`quells` passe par `activeEffects`**, comme `suppresses` : un effet magique ne fait rien tant que l'antimagie dure, et son temps continue. L'effet du champ lui-même compte encore.
- **`affects` et `cast` sont deux événements de plus** : faire quelque chose à quelqu'un d'autre, et avoir fini une incantation. Arrêt du temps finit avec le premier.
