# Moteur de jeu D&D 5e en TypeScript

> Ce document résume les intentions et les décisions de conception. Il ne décrit pas l'état d'avancement du code.

## Objectif

Construire un kernel de moteur de jeu Donjons & Dragons 5e en TypeScript, sous forme de monorepo.

Le moteur est découpé en petits packages à responsabilité claire, pour deux raisons :

- garder l'ensemble compréhensible ;
- réutiliser les briques pour une autre version de D&D, un kernel Warhammer, ou des usages hors jeu.

C'est un projet personnel, distinct du moteur 3D FdwEngine.

## Architecture en trois couches

| Couche             | Scope                             | Rôle                                                |
| ------------------ | --------------------------------- | --------------------------------------------------- |
| Briques génériques | `@fdw-kit/*`                      | Aucune notion de jeu (`pipeline`, `events`…)        |
| Tour par tour      | `@fdw-tgk/*`                      | Interface de plus haut niveau au-dessus des briques |
| Jeux de règles     | `@fdw-dnd5/*`, `@fdw-warhammer/*` | Règles propres à chaque jeu                         |

Les dépendances vont dans un seul sens : **jeux de règles → `tgk` → `kit`**. `kit` n'importe rien des deux autres couches.

Le découpage métier se fait par domaine (Core, Character, Combat, Equipment…). Les trois couches pourraient un jour devenir trois monorepos distincts.

## Principes

- **Tout est pipeline** : chaque action du jeu (attaque, jet de sauvegarde, soin…) passe par un pipeline.
- **Atomicité** : une action est appliquée entièrement ou pas du tout.
- **Explicabilité** : un journal dit ce qui a changé, et à cause de quoi.
- **Crash on fail** : la récupération d'erreur est toujours volontaire et explicite.
- **Asynchrone** : le jeu peut attendre une réaction ou une décision.

## `@fdw-kit/pipeline`

Un moteur de composition de middlewares asynchrone, générique et transactionnel. Les effets actifs (sorts, objets, conditions) sont des middlewares de signature `(ctx, next) => Promise<void>`.

### Exécution

- Les phases sont définies par chaque pipeline, pas globalement.
- L'ordre est numérique, façon z-index : le plus petit passe en premier. À égalité, l'ordre d'enregistrement fait foi.
- Les ordres sont typés par marque de type, avec `defineOrders`, `before` et `after`.
- Ne pas appeler `next()` interrompt la suite. L'appeler deux fois est une erreur.
- La liste des middlewares est figée au début de chaque exécution.
- Chaque middleware a une `source`, ce qui permet de retirer d'un coup tout ce qu'un effet a posé (`removeBySource`).

### Contexte et journal

- Le contexte d'entrée n'est jamais muté.
- Les modifications passent par `ctx.update(label, fn)`, sur un brouillon.
- Chaque `update` ajoute au journal les patches, le label, la source et l'ordre.
- Rejouer le journal sur l'entrée redonne la sortie.
- Les contextes sont des objets simples ; les entités se référencent par identifiant. L'imbrication est autorisée.
- Immer reste un détail interne, absent de l'API publique.

### Résultats et erreurs

| Situation                          | Comportement                                                                           |
| ---------------------------------- | -------------------------------------------------------------------------------------- |
| Succès                             | Objet à statut `success`                                                               |
| Refus prévu par les règles         | Objet à statut `failure`, avec un code de raison préfixé par domaine et un détail typé |
| Plantage                           | Erreur typée, aucun résultat                                                           |
| Annulation externe (`AbortSignal`) | Traitée comme un plantage                                                              |

Des invariants sont vérifiés au moment du commit. En cas de violation, rien n'est validé.

### Pipelines imbriqués

Un pipeline lancé depuis un middleware partage le brouillon de son parent. Il n'y a qu'un seul commit, à la racine.

### Contraintes techniques

- TypeScript strict, aucun `any` dans l'API publique.
- Aucun état global.
- Ni date ni aléatoire en interne.
- Tests poussés sur les chemins d'erreur, dont des tests de propriété (fast-check).

## `@fdw-kit/events`

Les événements servent à chaîner des pipelines **indépendants** (chacun avec son contexte et son commit) et à notifier l'extérieur (interface, game over).

- Un événement ne part qu'après le commit du pipeline qui l'émet.
- Les listeners sont attendus un par un, dans l'ordre d'abonnement, pour que tout soit traité avant le tour suivant.
- Une exception dans un listener fait planter la chaîne, sans annuler ce qui est déjà validé.
- La table d'événements est typée par jeu. Les noms sont préfixés par domaine, sans préfixe de jeu.
- Les données sont des objets simples.
- Les boucles sont bloquées par une profondeur maximale par bus (50 par défaut).
- La profondeur est suivie par un jeton explicite passé au listener, car le kernel doit tourner sous Node et dans le navigateur.

## Tour par tour (`@fdw-tgk`)

- Un **curseur de tour** (liste triée par initiative et pointeur), plutôt qu'une machine à états.
- Un pipeline de tour avec ses phases : début, actions, fin.
- Les réactions sont des middlewares posés sur les pipelines concernés ; la gestion des tours ne s'en occupe pas.
- Les transitions illégales sont interdites par des invariants vérifiés au commit.

## Dés

La gestion des dés existe déjà et reste hors du pipeline. Le générateur aléatoire est injectable pour les tests ; le jeu réel n'a pas à être déterministe.

## Points ouverts

- Outil de monorepo : Nx est l'habitude, mais le choix n'est pas arrêté.
- Forme exacte du jeton de profondeur des événements : à décider à l'implémentation.
