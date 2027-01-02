# Journal de bord

Ce qui a été fait, la date la plus récente en haut. Ce qui reste : [roadmap.md](roadmap.md).

## 1er janvier 2027

- **Lot 10, étape 3 : les sorts des niveaux 7 à 9**, selon les designs de [`srd`](design/srd.md), de [`magic`](design/magic.md) et de [`space`](design/space.md). Le lot 10 est terminé : les 339 sorts du SRD sont là.
  - `srd` passe de 286 à 339 sorts, et `spell-texts` a 33 textes de plus, comparés au PDF officiel. 93 sorts au total ne font rien tout seuls, et un test les liste. `wish` reproduit un autre sort, `teleportAway` dit où mène une téléportation.
  - `space` gagne les cages, l'antimagie, les vagues qui emportent, les zones qui agissent sur tous à la fois ou en finissant, la chute vers le haut et le plafond.
  - `magic` gagne un sort qui agit sans être lancé (`produce`), ce qui attend un déclencheur (`trigger`), les couches d'un mur (`peel`), plusieurs zones à la fois, ce qu'un sort fait à chaque cible selon ce qu'elle est, et les soins partagés.
  - `combat` gagne la mort sans dégâts, les dégâts que rien ne réduit, les tours à la suite (avec `@fdw-tgk/turn`) et l'effet qui agit au tour de qui l'a posé. `effects` gagne `quells` et `outlives`.
  - Un tutoriel, « Les tours volés », avec un exemple vivant, testé. Les combats tirés au hasard utilisent tous les sorts, au niveau 17.
  - Ces combats ont révélé des défauts : une zone finie par une nouvelle concentration n'agissait pas aussitôt, et marcher dans une gravité inversée cassait le chemin.

## 31 décembre 2026

- **Lot 10, étape 2 : les sorts des niveaux 4 à 6**, selon les designs de [`srd`](design/srd.md), de [`magic`](design/magic.md) et de [`space`](design/space.md). Restent les niveaux 7 à 9.
  - `srd` passe de 184 à 286 sorts, comparés un par un au PDF officiel (niveau, école, classes, portée, composantes, durée). `spell-texts` a 73 textes de plus ; 82 sorts au total ne font rien tout seuls, et un test les liste.
  - `space` gagne les murs nés d'un sort, pleins ou transparents, droits ou en anneau, les zones qui dérivent, qui ne visent ou ne tiennent dehors que certains types, qui arrêtent les sorts ou les téléportations, et un terrain qui coûte plus que le double.
  - `magic` gagne le côté d'un mur, les types choisis, la téléportation à plusieurs et ses accidents, briser une zone, ce que le lanceur a pendant son sort, une sauvegarde réglée d'avance ou d'une autre difficulté, un sort que rien ne dissipe.
  - `combat` gagne la baisse du maximum de points de vie jusqu'à un repos long, et la mort à 0 point de vie. `effects` gagne `unhindered`, `vulnerable` et `away: 'alone'`.
  - Un tutoriel, « Le caveau scellé », avec un exemple vivant, testé. Les combats tirés au hasard utilisent les nouveaux sorts, au niveau 11.
  - Les tests ont révélé des défauts : un mur né après une brume ne changeait pas ses cases, un esprit élémentaire faisait refaire la sauvegarde au même début de tour, et une zone réservée à certains types touchait tout le monde en apparaissant.

## 30 décembre 2026

- **Lot 10, étape 1 : les sorts mineurs et les niveaux 1 à 3**, selon les designs de [`srd`](design/srd.md) et de [`magic`](design/magic.md). Restent les niveaux 4 à 6, puis 7 à 9.
  - `srd` passe de 25 à 184 sorts : tous ceux des niveaux 0 à 3, et le Mur de feu. Aucun sort de lignage ne manque plus. `spell-texts` a le texte des 83 que le jeu joue ou termine ; les 50 qui ne font rien tout seuls sont listés par un test.
  - `magic` gagne le choix d'une option, les sorts lancés avec une arme, `again` pour réutiliser un sort, `undo` pour s'en défaire, les châtiments proposés après un coup, Chute de plume avant une chute.
  - `combat` gagne les pipelines `aim` et `fall`, et ce qui sert une fois par tour. `effects` gagne 25 modificateurs, et ce qu'un effet laisse en finissant.
  - `space` gagne la lumière d'un sort, les zones qui suivent une créature et celles qui comptent chaque pas.
  - La Faveur de rappel de sort épargne un emplacement.
  - Un tutoriel, « Le hallier de l'ermite », avec un exemple vivant, testé. Les combats tirés au hasard entre lanceurs utilisent tous les sorts, leurs options, leurs armes et leurs réutilisations.
- **Lot 9, étape 3 : les réactions et le choix des sorts**, selon les designs de [`magic`](design/magic.md) et de [`character`](design/character.md). Le lot 9 est terminé.
  - `magic` propose les sorts lancés en réaction quand leur moment vient : un coup reçu, une blessure, l'incantation d'un autre. Un sort contré perd l'action, pas l'emplacement. La dissipation met fin aux sorts d'une créature ou à une zone de la carte.
  - En combat, une incantation d'une minute ou plus, ou un rituel, prend une action Magie par tour (le refus `combat.too-long` disparaît). `ready` retient un sort, `release` le lance en réaction.
  - `combat` gagne `strike` et le pipeline `attacked`. `onAttacked` vaut aussi pour une attaque de sort, et lit désormais `pending.test`. `effects` retient le niveau d'un sort.
  - `character` gagne le choix des sorts, et ce qu'une option ou un don donne à un niveau plus haut. Les lignages de l'elfe, du gnome et du tieffelin et Initié à la magie donnent leurs sorts, avec leurs utilisations.
  - `srd` gagne quatre sorts : Bouclier, Contresort, Dissipation de la magie, Représailles infernales.
  - Un tutoriel, « Le duel de magiciens », avec un exemple vivant, testé. Les combats tirés au hasard sur une carte ajoutent les réactions, les rituels, les sorts retenus et la dissipation.
- **Lot 9, étape 2 : la magie sur la carte**, selon les designs de [`space`](design/space.md) et de [`magic`](design/magic.md). Reste l'étape 3 : les réactions, la dissipation et le choix des sorts.
  - `space` gagne les zones qui durent (`space.areas`) : elles changent le terrain, la vue et la lumière, agissent sur qui entre, commence ou finit son tour dedans, suivent une créature ou se déplacent. L'obscurité magique arrête la lumière et la vision dans le noir. Une zone de lumière et une d'obscurité se dissipent selon leur niveau.
  - `magic` gagne `MapMagic` : la distance, l'abri et la vue des cibles, les créatures d'une zone, la zone laissée sur la carte et liée à la concentration, son déplacement. `Magic` gagne `plan` et `affect`, pour un jeu sans carte.
  - `combat` prévient la carte de la fin d'une concentration (`released`).
  - `srd` gagne sept sorts (Ténèbres, Lumière du jour, Nappe de brouillard, Graisse, Rayon de lune, Esprits gardiens, Mur de feu) et `spills`, qui pose sur la carte les chausse-trapes, les billes et l'huile.
  - Un tutoriel, « Le couloir au clair de lune », avec un exemple vivant, testé. Il a révélé un défaut : un sort de zone sans personne dedans lançait quand même ses dés.
- **Lot 9, étape 1 : l'incantation, les emplacements et la concentration**, selon le [design](design/magic.md) d'un nouveau package, `@fdw-dnd5/magic`. Restent la magie sur la carte (étape 2), puis les réactions, la dissipation et le choix des sorts (étape 3). Les règles viennent du PDF officiel du SRD.
  - `magic` a les emplacements, dont ceux du pacte et le multiclassage, la préparation, le livre de sorts et les rituels. L'incantation est un pipeline : les composantes et le focaliseur, la portée, un emplacement par tour, l'armure non maîtrisée, un niveau supérieur, les sorts mineurs qui progressent.
  - `combat` gagne l'action Magie et la concentration. Lancer un sort verbal révèle qui se cache.
  - `character` porte ce qu'une créature sait lancer. `effects` sait quel effet dépend d'une concentration.
  - `srd` gagne `spells`, les 14 premiers sorts, un par mécanisme. La Faveur de voyage dimensionnel suit aussi l'action Magie, et le dé d'un goliath compte sur une attaque de sort.
  - Un guide, un tutoriel, « Tenir le sort », avec un exemple vivant, testé. Des combats tirés au hasard entre lanceurs ont révélé un défaut : un lanceur paralysé par son propre sort touchait encore les cibles suivantes.
- **Lot 8, étape 3 : les repos**, selon le [design](design/combat.md) de `combat`. Le lot 8 est terminé. Les règles viennent du PDF officiel du SRD.
  - `combat` gagne `shortRest` et `longRest`, avec l'interruption, la reprise et les 16 heures d'attente ; les dés de vie (`hitDice`), dépensés un par un ; le sommeil (`fallAsleep`) ; et `passTime`, qui fait passer les heures.
  - Pas de package `rest` : les repos sont des fonctions à part, à côté de la faim et de la soif.
  - `effects` gagne `sleepless` et `restless`.
  - `srd` gagne la transe de l'elfe et l'inspiration de l'humain. La peste des égouts gâche les repos.
  - Un guide, un tutoriel, « Une nuit au camp », avec un exemple vivant, testé. Les combats tirés au hasard avec le matériel finissent par des repos, interrompus ou non.
- **Lot 8, étape 2 : le matériel et la santé**, selon les designs de [`combat`](design/combat.md) et de [`srd`](design/srd.md). Restent les repos, l'étape 3.
  - `srd` gagne `gear` : les potions, l'antitoxine, la trousse de soins, les fioles et le filet lancés, les liens, le piège de chasse, les chausse-trapes, les billes et l'huile au sol, les lumières et la torche comme arme.
  - `srd` gagne `poisons` (les 14 du SRD et le poison simple, aussi en vente dans `items`) et `contagions` (les trois maladies magiques).
  - `combat` gagne les règles des poisons, dont l'enduit d'une arme et la récolte, la brûlure, le manque d'air, la faim et la soif. `outside` joue une action hors d'un combat, `happen` annonce l'aube ou un repos, `save` demande une sauvegarde.
  - `effects` sait suspendre un effet, arrêter ou réduire de moitié une vitesse, et retenir un épuisement ou des blessures. `character` a le type d'une créature, `space` la lumière en cône.
  - Les règles ont été relues dans le PDF officiel du SRD.
  - Un guide, un tutoriel, « Le feu et la fange », avec un exemple vivant, testé. Des combats tirés au hasard utilisent tout le matériel, les poisons et les maladies.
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
