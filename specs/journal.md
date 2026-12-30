# Journal de bord

Ce qui a été fait, la date la plus récente en haut. Ce qui reste : [roadmap.md](roadmap.md).

## 30 décembre 2026

- **Lot 8, étape 1 : l'inventaire**, selon le [design](design/equipment.md) d'`equipment`. Ce que font les objets et les repos sont les étapes 2 et 3.
  - `equipment` gagne les pièces, les objets, les contenants, le poids et la charge, l'achat, la vente, la fabrication et les munitions retrouvées après un combat.
  - `srd` gagne `items`, tout ce qui s'achète et se porte, et `mounts`, les montures et les véhicules. Les outils ont la difficulté de leurs usages.
  - La création propose l'équipement de départ de l'historique et de la classe, ou leur argent.
  - `combat` compte la force exigée par une armure et la surcharge, et gagne `changeShield`. Les munitions se comptent par objet (`arrow`) et non plus par arme.
  - Les données ont été comparées au tableau du SRD officiel, dont le PDF contient aussi le glossaire. Un défaut corrigé : trois jeux sur quatre se testaient avec une autre caractéristique que la sagesse.
  - Un guide, un tutoriel, « Jour de marché », avec un exemple vivant, testé. Des inventaires reçoivent des actions tirées au hasard, sans jamais perdre ni créer un objet.
- **Lot 7, étape 2 : les traits et les dons en combat.** Le lot 7 est terminé. Ce qui dépend d'un sort ou d'un repos est aux lots 8 à 10.
  - `srd` gagne `@fdw-dnd5/srd/traits` ([design](design/srd.md)) : les traits des neuf espèces, Vigilant, Agresseur sauvage, Lutteur, les quatre styles de combat et les faveurs épiques. Ce qui aide toujours agit tout seul, le reste se demande au joueur ou s'appelle à son tour.
  - `combatantOf` pose les effets et les ressources d'après la fiche, et `Combat` reçoit leurs définitions.
  - `combat` gagne deux moments (`onHurt`, `onWitnessed`), `blast` pour une zone, `spendAttack`, `resize` et `swapInitiative`. `effects` change aussi la taille, les sens et les vitesses.
  - `space` limite une téléportation, fait grandir une créature, et laisse un halfelin passer et se cacher derrière plus grand que lui.
  - `@fdw-tgk/turn` gagne `swap`, qui échange deux places.
  - Un guide, un tutoriel, « Le souffle du dragon », avec un exemple vivant, testé. Des combats tirés au hasard opposent des créatures aux traits et aux dons tirés au hasard.
  - Le test au hasard de `space` échouait quand les deux derniers combattants mouraient au même tour : il s'arrête désormais là.
- **Lot 7, étape 1 : créer un personnage et le faire évoluer**, selon le [design](design/character.md) de `character`. Les traits et les dons qui n'agissent qu'en combat sont l'étape 2.
  - `character` garde les décisions du joueur dans un `Build`. `resolveBuild` en tire la fiche, les choix restants et les erreurs, niveau par niveau.
  - Les trois méthodes pour les caractéristiques, les espèces, les historiques, les langues, l'alignement, les dons et leurs prérequis, l'expérience, le multiclassage, les dés de vie lancés.
  - Les tests d'outils (`toolCheck`), avec l'avantage de qui maîtrise aussi la compétence.
  - `srd` gagne les 9 espèces, les 4 historiques, les 12 classes (leurs maîtrises et leurs dons), les 17 dons, les 37 outils et les langues, avec leurs noms.
  - `combat` gagne `combatantOf`, qui prépare un combattant depuis une fiche. `DamageType` passe d'`equipment` à `core`, qui le partage avec `character`.
  - Un guide, un tutoriel, « Un héros, choix par choix », avec un exemple vivant, testé. Des personnages tirés au hasard, du niveau 1 au niveau 20, vont tous au bout de leur création.
  - Les combats tirés au hasard échouaient environ une fois sur dix : une situation rare (un retour, un cavalier, un mourant) n'était pas toujours atteinte. Le tirage y mène désormais.
- **Lot 6, la carte et les positions : `@fdw-dnd5/space`**, selon son [design](design/space.md). Le lot 6 est terminé. La carte est facultative : sans elle, le jeu donne toujours les distances et les cibles.
  - Les cases, les lignes et les chemins sont dans un nouveau package de `fdw-tgk`, `@fdw-tgk/grid`, sans règle de D&D.
  - Le déplacement case par case, avec l'espace de chaque taille, le terrain difficile, les autres créatures, les passages étroits et la hauteur. Les attaques d'opportunité sont proposées en route.
  - Les abris, la lumière et la vue, calculés pour chaque attaque. Se cacher, chercher, aider et tirer de près en tiennent compte.
  - Les six zones d'effet, et les créatures touchées avec leur abri.
  - Être poussé, tiré, téléporté, tomber, sauter, monter et descendre de selle. Une empoignade finit quand les deux s'éloignent.
  - `combat` y gagne `placement`, `unseen`, `movementCost`, `action`, et `push` depuis un point ou vers lui.
  - Un défaut corrigé dans `combat` : l'esquive gênait aussi un attaquant que la cible ne voit pas.
  - Un guide, un tutoriel, « La crypte obscure », avec un exemple vivant, testé. Des combats tirés au hasard se jouent sur des cartes tirées au hasard.

## 29 décembre 2026

- **Lot 5, étape 2 : les créatures et leur milieu.** Le lot 5 est terminé.
  - `character` porte la taille et les sens, et calcule la distance d'un saut. La taille limite l'empoignade, la bousculade et la botte `push`.
  - `combat` a les autres vitesses, le saut, la chute, le combat monté, le combat sous l'eau et les abris. La vision aveugle et la vision véritable comptent dans les attaques.
  - Un mort peut revenir dans les tours (`revive`). `@fdw-tgk/turn` gagne `rejoin`, et `moveBefore` pour la monture, qui prend l'initiative de son cavalier.
  - Une arme à distance qui se lance, comme la fléchette, quitte la main : elle y restait.
  - Un nouveau package, [`@fdw-dnd5/srd`](design/srd.md) : les 38 armes, les 12 armures et le bouclier du SRD, avec leurs noms en anglais et en français.
  - Un guide, un tutoriel, « Une charge sur le pont », avec un exemple vivant, testé. Les combats tirés au hasard ont aussi des montures, des chutes et des retours ; ils ont révélé qu'une créature inconsciente acceptait un cavalier.
- **Lot 5, étape 1 : les actions et les attaques**, selon le [design](design/combat.md) de `combat`.
  - Toutes les actions de 2024 : se désengager, se cacher, chercher, étudier, influencer, aider (premiers secours compris), se tenir prêt, utiliser un objet.
  - L'attaque d'opportunité (`leaveReach`), l'attaque à mains nues, l'empoignade, la bousculade, s'échapper et traîner.
  - Le combat à deux armes, `heavy` et `loading`, les armes improvisées ou sans dé, les huit bottes d'arme, et assommer au lieu de tuer.
  - `equipment` porte les armes et les bottes connues. `@fdw-tgk/dice` accepte un montant fixe (`1`), pour la sarbacane.
  - Un tutoriel, « Deux lames et un fuyard », avec un exemple vivant, testé. Les combats tirés au hasard jouent aussi ces actions.
- **Lot 4, `@fdw-dnd5/effects`** : le socle de tout ce qui dure, selon son [design](design/effects.md).
  - Les effets actifs sont dans l'état, sur la créature qui les porte. Leur comportement est une définition, enregistrée une fois (`Combat.register`).
  - Les durées en tours ou en secondes, la fin par une sauvegarde répétée ou un événement, le cumul des effets du même nom.
  - Les ressources et leur récupération, et les décisions demandées au jeu (une réaction, une relance, un choix). L'inspiration héroïque les utilise.
  - `combat` passe dessus : une condition est un effet comme un autre. `Combatant.conditions` devient `conditionsOf(combatant)` ; `Until`, `CONDITIONS`, `hasCondition` et `isIncapacitated` s'importent d'`effects`.
  - Un guide, un tutoriel avec un exemple vivant, testé, et la référence d'API. Les combats tirés au hasard ont aussi des effets, des ressources et des relances.
- La [roadmap](roadmap.md) couvre désormais toutes les règles de D&D 5e, en douze lots (4 à 15), du socle des effets à la campagne. Trois choix sont validés : l'édition de 2024 seule, le contenu du SRD 5.2.1 seul, les règles séparées du contenu.
- **Lot 3, la publication de la documentation** : [en ligne](https://benjamin-fukdawurld.github.io/fdw-dnd5/). Le lot 3 est terminé ; chaque page du site publié répond et chaque exemple y affiche la même sortie que Node.
  - Sur `main`, la CI publie sur GitHub Pages la documentation qu'elle vient de vérifier (job `publish`). Un push n'interrompt plus une CI de `main` en cours.
  - `npm run docs:examples` clique sur chaque bouton « Exécuter » dans Chrome et compare avec la sortie de Node. Il pilote le Chrome de la machine (`playwright-core`), sans télécharger de navigateur.
  - `combat` a des tests de propriété sur des combats entiers tirés au hasard (`fast-check`). Ils n'ont révélé aucun défaut.
- La CI échouait sur GitHub avant sa première vérification : ce dépôt est au format SHA-256 (`fdw-kit` et `fdw-tgk` sont en SHA-1), que `actions/checkout@v5` ne sait pas lire. Elle passe à la version 7.
- **La règle ESLint `local/linked-dependencies`** suit celle de `fdw-tgk` (son lot 2), pour `@fdw-kit/*` et `@fdw-tgk/*` : elle signale aussi une dépendance déclarée mais plus importée, et une version déclarée qui n'est pas celle du package lié. Nx relance ses tâches quand une de ces versions change (`tools/repo/linked-versions.mjs`).
- La publication sur npm est déscopée pour l'instant. Seule la documentation sera publiée, sur GitHub Pages, une fois tout le reste terminé.
- **Lot 2, `@fdw-dnd5/combat`** : le dernier domaine, selon le [design](design/combat.md). Le lot 2 est terminé.
  - Les points de vie, les dégâts (critique, résistances), le soin et les jets de sauvegarde contre la mort.
  - Les conditions et l'épuisement, avec leur durée, traduits en un seul effet sur le pipeline de `core`.
  - L'attaque en trois étapes, avec la portée, les munitions et les mains ; l'initiative, le budget d'un tour et ses actions.
  - `equipment` gagne la propriété d'arme `natural`, pour ce qui n'occupe pas de main.
  - Un guide, un tutoriel avec un combat entier en exemple vivant, testé, et la référence d'API.
- **Lot 2, `@fdw-dnd5/character` et `@fdw-dnd5/equipment`** : ce qu'une créature est et ce qu'elle porte.
  - `character` ([design](design/character.md)) : la fiche, les niveaux, les points de vie maximum, les compétences, les sauvegardes et les scores passifs.
  - `equipment` ([design](design/equipment.md)) : la classe d'armure, l'attaque et les dégâts d'une arme, et le désavantage d'une armure bruyante ou non maîtrisée, posé comme effet sur le pipeline de `core`.
  - Chacun a son guide, son tutoriel avec un exemple vivant, testé, et sa référence d'API.
- **Lot 1, `@fdw-dnd5/core`** : les caractéristiques, le bonus de maîtrise et le test de d20 en pipeline (test de caractéristique, sauvegarde, attaque), selon le [design](design/core.md).
  - Les dés vont dans un nouveau package, `@fdw-tgk/dice`, car ils servent à tout jeu de règles. Le dépôt `dice` d'origine n'est pas repris : `pipeline` refuse ses instances de classe, et son hasard ne s'injecte pas.
  - La règle ESLint `local/linked-dependencies` vient de `fdw-tgk`, étendue à `@fdw-tgk/*`.
  - La documentation a son guide, un tutoriel avec deux exemples vivants, testés, et la référence d'API générée (`starlight-typedoc`).
- Le projet est réparti en trois dépôts : `pipeline` part dans [fdw-kit](https://github.com/benjamin-fukdawurld/fdw-kit), le tour par tour dans [fdw-tgk](https://github.com/benjamin-fukdawurld/fdw-tgk). `kit/` et `concat.ts`, devenus inutiles ici, sont supprimés.
- Nx est retenu comme outil de monorepo, un point ouvert d'`objective.md`.
- L'espace de travail est renommé `@fdw-dnd5/source` ; la couverture, le CI (sans Nx Cloud) et la documentation Starlight sont en place.
- `@fdw-dnd5/core` est un squelette vide ; ses tests vérifient les liens avec `fdw-kit` et `fdw-tgk`.
- Warhammer et les autres jeux ne sont pas dans la roadmap.
- `apps/docs` déclare `cookie` : sans elle, le build d'Astro prend la vieille version amenée par `verdaccio`.
- Le registre npm local (`npx nx local-registry registry`) a son projet, `tools/registry` : à la racine, il faisait prendre les packages des dépôts voisins pour une application par la règle `@nx/enforce-module-boundaries`.
