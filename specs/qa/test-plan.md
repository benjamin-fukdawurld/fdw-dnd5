# Plan de test des packages

Ce qui est vérifié, package par package, et ce qui manque. La stratégie : [README.md](README.md).

## Les packages

### `packages/core`

- **Vérifié** : les modificateurs et le bonus de maîtrise à leurs paliers et hors bornes, les trois formes de test, avec et sans difficulté, l'avantage et le désavantage qui s'annulent, le 1 et le 20 naturels, la plage critique élargie, les résultats automatiques avant et après le jet, les effets placés avant, entre et après les deux étapes, les champs et les refus ajoutés par le jeu, le journal rejoué, les bonus et difficultés invalides.

### `packages/character`

- **Vérifié** : le bonus de maîtrise d'après toutes les classes, les fiches impossibles, le passage de niveau (classe connue, nouvelle, dé de vie différent, niveau 21), les points de vie maximum et leur minimum par niveau, les bonus de chaque forme de test, l'expertise, une caractéristique inhabituelle, la situation ajoutée à la fiche, les scores passifs, la taille et les sens d'une fiche et leur comparaison, la distance d'un saut, un test de la fiche lancé dans le pipeline, un test d'outil avec ou sans compétence ; les dés de vie lancés et impossibles ; les trois méthodes de caractéristiques et leurs valeurs refusées, la table d'expérience dans les deux sens (`scores.spec.ts`) ; la création (`build.spec.ts`) : chaque étape manquante, chaque type de choix, chaque code d'erreur, les choix ouverts par une réponse, les réponses mises de côté, les maîtrises et les prérequis d'une seconde classe, un don jugé à son niveau, repris ou repris autrement, les caractéristiques augmentées par chaque don, l'équipement et l'argent de départ ; ce qu'une créature sait lancer, copié sur la fiche ; le choix des sorts, ceux déjà connus, leurs utilisations, et ce qu'une option ou un don donne à un niveau plus haut.

### `packages/equipment`

- **Vérifié** : la classe d'armure de chaque catégorie, sans armure et avec un bouclier maîtrisé ou non, la caractéristique d'une arme, les bonus d'attaque et la maîtrise par catégorie ou par arme, les dégâts à une et deux mains, fixes, d'une attaque supplémentaire et à mains nues, une arme lourde ou improvisée, la botte de qui la connaît, l'effet d'une armure sur chaque forme de test, son retrait, l'équipement invalide ; la force exigée et le temps pour changer d'armure ; l'inventaire (`inventory.spec.ts`) : les pièces et la monnaie, les lots, les prix, la capacité de chaque taille, les contenants l'un dans l'autre, les étuis, un paquetage ouvert, donner un sac plein, chaque refus, la fabrication, les munitions retrouvées.
- **Vérifié au hasard** : un paiement ne perd ni ne crée une pièce ; des suites d'actions sur deux inventaires gardent les clés uniques, le poids total et les limites des sacs.

### `packages/effects`

- **Vérifié** : les valeurs par défaut et les effets invalides, le remplacement, le plus fort ou le dernier de deux effets du même nom, un par source, les conditions qu'ils portent, les durées et leurs conversions entre tours et secondes, la fin à un tour, avec le temps ou par un événement, les deux comptes mélangés, les ressources dépensées et rendues (nombre, dés, recharge, repos), les réponses valides, déclinées et invalides, le script des tests ; chaque modificateur (cumulé, le dernier ou le plus haut) et ses valeurs invalides, ce qui revient à tout tour ou à l'initiative ; un effet suspendu, ce qu'il cesse de faire et sa reprise (`effects.spec.ts`) ; un effet tenu par la concentration d'un autre ; le niveau du sort qui l'a posé ; ce qu'il laisse en finissant, une condition écartée.
- **Manques** : aucun connu.

### `packages/combat`

- **Vérifié** : les points de vie (temporaires, chute, mort immédiate, soin), les jets de sauvegarde contre la mort, chaque condition sur les tests, la vitesse et les actions, leur durée, l'épuisement, les défenses et leurs arrondis, la portée, les munitions, les mains, le coût des attaques et des actions, chaque refus et ce qu'il défait, l'initiative et ses égalités, les phases d'un tour, les effets du jeu sur chaque pipeline, chaque moment d'une définition, des sorts du SRD (Bénédiction, Bouclier, Immobilisation de personne, Invisibilité), les réactions et les ressources payées avec un jet, l'inspiration héroïque, les sauvegardes répétées, l'entrée et la sortie d'un combat, une attaque au milieu d'une autre, le journal rejoué, un combattant tiré d'une fiche ; chaque action du tour et chaque botte d'arme (`actions.spec.ts`), l'empoignade et ses fins, l'attaque d'opportunité et chaque cas où elle n'est pas proposée, les attaques supplémentaires, le rechargement, l'aide consommée par le bon jet, la cachette trouvée, le déplacement préparé, la cible assommée, les munitions partagées, le bouclier mis et posé ; les créatures et leur milieu (`environment.spec.ts`) : chaque vitesse et son surcoût, le saut, la chute et le plongeon, les limites de taille, les sens, les abris, l'eau, la monture contrôlée ou non, chaque refus de monter, chaque façon de tomber de selle, le retour d'un mort, l'armure trop lourde et la surcharge ; ce qu'une carte apporte (`map.spec.ts`) : qui ne voit pas l'autre, qui est poussé ou désarçonné, le coût d'un déplacement, une action du jeu défaite par son refus ; de quoi porter les traits (`traits.spec.ts`) : les effets et les ressources tirés d'une fiche, les moments `onHurt` et `onWitnessed`, une zone et ses sauvegardes, une attaque dépensée autrement, la taille qui change et ce qu'elle fait à une monture, l'échange d'initiative et ses refus, ce qui sert une fois par tour ; les dangers et les besoins (`hazards.spec.ts`) : le feu et comment l'éteindre, retenir son souffle ou étouffer, l'épuisement rendu avec l'air, chaque degré de faim et de soif et ce que rien ne guérit, les actions et les événements hors d'un combat ; les poisons (`poisons.spec.ts`) : chaque voie, la sauvegarde répétée, la rechute, l'attente, une lame et des munitions enduites, réveiller, guérir et récolter ; les repos (`rests.spec.ts`) : les dés de vie un par un, relancés ou réduits de moitié, tout ce que rend un repos long et ce qu'un effet retient, les heures qui passent, l'attente, l'interruption et la reprise, le sommeil et chaque refus ; la concentration (`concentration.spec.ts`) : sa sauvegarde et sa difficulté, chacune de ses fins, ce qu'elle retire et ce qui y met fin en retour ; l'action Magie ; une réaction au jet d'une attaque, avec une arme ou un sort ; les utilisations de sorts tirées d'une fiche ; chaque modificateur que demandent les sorts (`modifiers.spec.ts`) : la taille, l'armure, les vitesses, le saut et la chute, les points de vie, chaque action refusée, les conditions écartées, qui est hors d'atteinte ou protégé, ce qui reste après un effet, ce qui sert une fois par tour.
- **Vérifié au hasard** : des combats entiers, de deux à quatre créatures (`fights.spec.ts`). Après chaque action, l'état respecte les règles et une action refusée n'a rien changé ; chaque mort et chaque retour sont annoncés une fois ; une monture contrôlée précède son cavalier dans les tours ; le journal se rejoue ; l'état survit à une sauvegarde ; les mêmes dés donnent le même combat.

### `packages/space`

- **Vérifié** : l'espace et la place de chaque taille, les distances et les hauteurs, les passages étroits, les chemins autour des murs et à travers les créatures, chaque refus d'un déplacement et ce qu'il laisse intact, les attaques d'opportunité et ce qui arrête en route, la créature traînée et la fin d'une empoignade, être poussé, tiré, téléporté, tomber, sauter, la monture et son cavalier, chaque degré d'abri, la lumière et son arrêt par un mur, chaque sens, se cacher, chercher, aider et tirer de près, chaque zone d'effet, sa hauteur et son arrêt par un mur ; une téléportation trop loin ou hors de vue, une créature qui grandit avec ou sans la place, le halfelin qui passe et se cache derrière plus grand que lui, qui est dans l'ombre ; la lumière en cône ; les zones qui durent (`areas.spec.ts`) : chaque moment et chaque limite, qui est épargné, ce que l'on a dedans et sa fin, la durée, la concentration dans les deux sens, une zone qui finit pendant qu'elle agit, une zone déplacée ou qui suit une créature, ce qui arrête un déplacement, être poussé, sauter, se téléporter ou tomber dedans, la brume, l'obscurité magique devant chaque sens, la lumière d'une zone, la dissipation ; une zone attachée à une créature, chaque pas dedans, ce qu'elle retient, la lumière d'un sort sur une zone ou une créature, et l'obscurité qui l'éteint.
- **Vérifié au hasard** (`fights.spec.ts`) : des combats entiers sur des cartes tirées au hasard. Après chaque action, chaque créature tient dans sa place, un cavalier est sur sa monture, une empoignade ne dépasse pas 5 pieds et une action refusée n'a rien changé ; un chemin coûte ce qu'il annonce ; le journal se rejoue ; l'état survit à une sauvegarde.
- **Manques** : l'allonge des créatures dans la troisième dimension n'est vérifiée que sur quelques cas.

### `packages/magic`

- **Vérifié** : les emplacements de chaque progression, le multiclassage, le pacte à part (`slots.spec.ts`) ; chaque défaut d'une liste préparée ; l'incantation (`magic.spec.ts`) : chaque refus et ce qu'il laisse intact, chaque composante et chaque focaliseur, l'emplacement choisi par défaut ou demandé, un seul par tour, les sorts gratuits, les rituels, les cibles et leur portée, les projectiles répartis, l'attaque, la sauvegarde, les dégâts, les soins et les effets, un niveau supérieur, les sorts mineurs qui progressent, la concentration et sa perte au milieu d'un sort, y mettre fin soi-même, un sort hors d'un combat ; un sort de zone qui dure, sans carte ; la magie sur la carte (`map.spec.ts`) : la distance, l'abri et la vue d'une cible, chaque forme de zone et son origine, chaque refus, une zone posée, déplacée, dissipée ou perdue aussitôt, une fois par tour, les deux côtés d'un mur ; les réactions (`reactions.spec.ts`) : chaque déclencheur, ce qui n'est pas proposé, le choix de l'emplacement, un sort contré et ce qu'il coûte, un contresort contré, la dissipation avec et sans test, d'une créature ou d'une zone, une incantation longue menée à bout ou perdue, un sort retenu, lancé, gardé ou perdu ; chaque chose qu'un sort peut faire (`deeds.spec.ts`) : les options, les paliers, la suite, l'arme, la chaîne, les malédictions, la mort, ce que l'on refait et ce que l'on défait, un geste raté, l'emplacement épargné.
- **Vérifié au hasard** : voir `packages/srd`, dont les combats entre lanceurs utilisent les vrais sorts.

### `packages/srd`

- **Vérifié** : le nombre d'armes et d'armures par catégorie, la cohérence de chacune (identifiant, dés lisibles, portée, propriétés), quelques valeurs du SRD, un nom unique dans chaque langue, l'attribution ; les objets (`items.spec.ts`) : leur nombre, ce qu'ils citent, le poids de chaque paquetage, la munition de chaque arme, ce que fabriquent les outils ; l'équipement de départ de chaque classe, dont la valeur est comparée à l'argent proposé à sa place ; ce qui fait un personnage (`characters.spec.ts`) : le nombre d'entrées, les identifiants cités qui existent tous, les niveaux qui donnent un don, un nain guerrier de niveau 4 entier, les sorts des lignages et d'Initié à la magie ; chaque trait et chaque don en combat (`traits.spec.ts`) : ce qu'il change, quand il se propose ou non, ses utilisations et leur retour, chaque refus ; le matériel (`gear.spec.ts`) : chaque objet, sa portée, son coût, chaque refus, un lancer sans voir ou à l'abri, chaque façon de se libérer ; chaque poison (`poisons.spec.ts`) et chaque maladie, de l'exposition à la guérison, et les repos qu'elle gâche (`contagions.spec.ts`) ; les 184 sorts : leur nombre par niveau, leur cohérence, la liste de ceux que le jeu joue et leur texte (`spells.spec.ts`), ce que font ceux qui ont une règle à part (`spell-effects.spec.ts`), et ceux qui durent sur la carte (`map-fights.spec.ts`) ; ce qui se répand au sol sur une carte (`spills.spec.ts`).
- **Vérifié au hasard** : des personnages de toute espèce et de une à trois classes, du niveau 1 au niveau 20. Chacun peut être terminé sans erreur, ses caractéristiques restent dans leurs bornes, et sa sauvegarde redonne la même fiche. Des combats entiers entre créatures aux traits et aux dons tirés au hasard (`fights.spec.ts`). D'autres combats utilisent tout le matériel, les poisons et les maladies, avec des jours qui passent, puis des repos, interrompus ou non (`gear-fights.spec.ts`). Des combats entre lanceurs tirent au hasard les sorts, leurs options, leurs armes, les cibles et les emplacements, puis les réutilisent ou s'en défont (`spells.spec.ts`). D'autres, sur des cartes tirées au hasard, posent, déplacent et traversent les zones (`map-fights.spec.ts`) : chacune sait à tout moment qui est dedans, et personne ne garde ce qu'il y avait. On y réagit une fois sur deux, on y lance des rituels, on y retient des sorts et on y dissipe la magie.
- **Manques** : chaque valeur comparée à celle du SRD, car sa copie est hors du dépôt.

### `apps/docs`

- **Vérifié** : ce qu'affiche chaque exemple vivant des tutoriels (`src/examples/examples.spec.ts`), dont les liens avec `@fdw-tgk/turn` et `@fdw-tgk/grid`.
- **Vérifié dans Chrome** : le bouton « Exécuter » de chaque exemple, en anglais et en français, donc les packages que les exemples utilisent (`npm run docs:examples`).
- **Manques** : les autres navigateurs.

### `tools/eslint`

- **Vérifié** : chaque forme d'import d'un package lié non déclaré ; un package lié déclaré mais importé nulle part, ou seulement par un spec, un commentaire ou une chaîne ; une version déclarée différente de celle du package lié, ou en plage ; les autres packages et les autres champs ignorés.
- **Manques** : un import fait seulement par une page `.mdx` ou `.astro`, que la règle ne lit pas.

## La couverture relevée

Écrite par `npm run coverage`, puis `npm run coverage:update`. Un tiret : pas de code à couvrir.

<!-- coverage:start -->

| Package            |   Lines | Branches | Functions | Statements |
| ------------------ | ------: | -------: | --------: | ---------: |
| apps/docs          | 100.0 % |   84.7 % |   100.0 % |     99.7 % |
| packages/character | 100.0 % |   98.9 % |   100.0 % |    100.0 % |
| packages/combat    | 100.0 % |   99.6 % |   100.0 % |    100.0 % |
| packages/core      | 100.0 % |  100.0 % |   100.0 % |    100.0 % |
| packages/effects   | 100.0 % |  100.0 % |   100.0 % |    100.0 % |
| packages/equipment | 100.0 % |  100.0 % |   100.0 % |    100.0 % |
| packages/magic     | 100.0 % |   99.8 % |   100.0 % |    100.0 % |
| packages/space     | 100.0 % |   98.7 % |   100.0 % |     99.9 % |
| packages/srd       | 100.0 % |  100.0 % |   100.0 % |    100.0 % |

<!-- coverage:end -->
