# Roadmap

Ce qui reste à faire, dans l'ordre. Ce qui est fait est au [journal](journal.md).

Le but : couvrir toutes les règles de D&D 5e, de la création d'un personnage à une campagne entière. Les règles s'appuient sur `fdw-kit` et `fdw-tgk`, qui avancent d'abord : ce qui n'est pas propre à D&D y entre par leurs propres roadmaps, au début du lot qui en a besoin.

## Les choix

- **L'édition : celle de 2024 seule**, comme `combat` et `equipment` l'ont déjà choisi. Suivre aussi celle de 2014 doublerait chaque règle et chaque catalogue.
- **Le contenu : celui du SRD 5.2.1 seul**, publié sous [CC-BY-4.0](https://www.dndbeyond.com/srd), avec son attribution. Il a les 12 classes avec une sous-classe chacune, mais pas tout le contenu des livres : ni l'artificier, ni le tyrannœil. Le reste s'ajoute par un jeu, avec la même API.
- **Les règles et le contenu sont séparés.** Les packages de règles n'ont aucun catalogue. Le contenu va dans `@fdw-dnd5/srd`, une entrée par domaine (`srd/spells`, `srd/monsters`…). Les identifiants sont en anglais, les noms en anglais et en français.

## Vue d'ensemble

| Lot | Sujet                                      | Packages           | Dépend de |
| --- | ------------------------------------------ | ------------------ | --------- |
| 9   | La magie : le moteur                       | `magic`            |           |
| 10  | La magie : les sorts                       | `srd`              | 9         |
| 11  | Les classes                                | `classes`, `srd`   | 10        |
| 12  | Les monstres et les rencontres             | `monsters`, `srd`  | 10        |
| 13  | Les objets magiques                        | `equipment`, `srd` | 10        |
| 14  | L'exploration et les interactions sociales | `adventure`        |           |
| 15  | La campagne                                | `campaign`         | tous      |

Les noms des nouveaux packages sont provisoires : le design de chaque lot les fixe. Un lot découpé en étapes livre chacune d'elles en entier, avec ses tests et sa documentation.

## Lot 9 : la magie, le moteur

- Les emplacements de sort, la magie de pacte, le multiclassage des lanceurs.
- Les sorts connus et préparés, les sorts mineurs, le livre de sorts, les rituels.
- L'incantation en pipeline : le temps, la portée, les composantes (verbale, somatique, matérielle), le focaliseur, un seul emplacement dépensé par tour.
- Le DD de sauvegarde et l'attaque de sort ; les cibles et les zones de `space`.
- Les zones qui durent sur la carte (une brume, un mur de feu, et ce qui se répand au sol : chausse-trapes, billes, huile) et l'obscurité magique, que la vision dans le noir ne perce pas.
- Un sort autre qu'un sort mineur interrompt un repos : le jeu le dit déjà (`interruptedAfter`), le moteur pourrait le vérifier.
- **La concentration** : une seule à la fois, la sauvegarde aux dégâts, sa fin qui retire ses effets.
- Lancer à un niveau supérieur, l'amélioration des sorts mineurs avec le niveau.
- Les réactions magiques (Bouclier, Contresort) et la dissipation.
- Lancer en armure non maîtrisée.
- Dans la création : le choix des sorts, ceux des lignages (elfe, gnome, tieffelin) et d'Initié à la magie.
- L'action Magie, qui permet aussi la téléportation de la Faveur de voyage dimensionnel (`followUp`).
- Une dizaine de sorts choisis pour couvrir chaque mécanisme, avant le catalogue.

## Lot 10 : la magie, les sorts

Tous les sorts du SRD, en trois étapes : les sorts mineurs et les niveaux 1 à 3, les niveaux 4 à 6, les niveaux 7 à 9.

- Un sort courant se décrit en données ; seul un sort à part demande du code.
- Un sort dont l'effet revient au meneur (Souhait, Illusion majeure) donne ses cibles, sa durée et son texte, et laisse le jeu trancher.
- Ceux qui font apparaître ou changent une créature attendent les blocs du lot 12.
- La Faveur de rappel de sort, dans `srd/traits`.
- Un test vérifie que le catalogue est complet, et liste les sorts sans automatisme.

## Lot 11 : les classes

- Le moteur : les tables de progression, les capacités par niveau, la sous-classe, les choix à faire et à refaire. Les maîtrises, les dons et le style de combat de chaque classe sont déjà dans `srd/classes`.
- Les choix à ajouter à la création : l'expertise, les bottes d'arme, changer de style de combat, les sorts mineurs à la place d'un style (paladin, rôdeur).
- **Étape 1, les martiaux** : barbare, guerrier, moine, roublard.
- **Étape 2, les demi-lanceurs et le soutien** : paladin, rôdeur, barde, clerc.
- **Étape 3, les lanceurs** : druide, ensorceleur, magicien, occultiste. La forme sauvage du druide attend le lot 12.
- Chaque classe va du niveau 1 au niveau 20, avec sa sous-classe du SRD et un personnage joué à plusieurs niveaux en test.

## Lot 12 : les monstres et les rencontres

**Étape 1, le moteur**

- Le bloc de statistiques : le type, la taille, les sens, les défenses, les traits, les actions, le facteur de puissance.
- Les attaques multiples, les capacités à recharge, les actions et résistances légendaires, les effets de repaire.
- Les dés de vie d'un bloc (`hitDice` existe déjà).
- Ce qui baisse le maximum de points de vie ou une caractéristique, jusqu'à la fin d'un repos long.
- L'incantation des monstres, les groupes de monstres et leur initiative.
- Le budget d'expérience d'une rencontre et sa difficulté.
- Les invocations, les compagnons, les métamorphoses et la forme sauvage, avec les sorts et la capacité laissés en attente par les lots 10 et 11.

**Étape 2, le catalogue** : tous les monstres du SRD, par facteur de puissance.

## Lot 13 : les objets magiques

- La rareté, l'identification, l'harmonisation et sa limite de trois objets.
- Les charges et leur récupération, les objets maudits, les objets intelligents.
- Les potions, les parchemins et les objets qui lancent un sort.
- La fabrication d'un objet magique.
- `srd` : tous les objets magiques.

## Lot 14 : l'exploration et les interactions sociales

- Le temps hors combat, le rythme de voyage, l'orientation, la recherche de nourriture, la marche forcée.
- La discrétion et la perception hors combat, les tests de groupe.
- Les objets et les structures : la classe d'armure, les points de vie, les portes et les serrures. Y compris couper un filet (CA 10, 5 points de vie) et lancer une fiole sur un objet.
- Les pièges, les dangers, les températures extrêmes, l'altitude.
- L'attitude d'un personnage non joueur et l'influence.
- Les véhicules, leur déplacement et leur combat.

## Lot 15 : la campagne

- Le groupe, les récompenses en expérience ou par étapes, les trésors.
- Les activités entre deux aventures, avec le train de vie, l'auberge, les services et les employés.
- La sauvegarde et la reprise d'une partie, avec une version du format.
- **L'épreuve finale** : une aventure courte jouée de bout en bout en test (création, exploration, dialogue, combats, repos, passage de niveau), et son tutoriel.

## Avant la release officielle : les règles à vérifier

Le glossaire des règles (« Rules Glossary ») manque dans la copie locale du SRD 5.2.1, mais il est dans le [PDF officiel](https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf), que `pdftotext` lit bien. Les règles ci-dessous sont écrites de mémoire, sauf mention contraire : les relire dans le [SRD officiel](https://www.dndbeyond.com/srd), corriger le code, les tests et les guides, puis retirer la ligne. Un lot qui écrit une autre règle sans son texte l'ajoute ici.

**Les actions** (`combat`)

- **Se cacher** : la difficulté de 15, l'état invisible, le total comme difficulté pour être trouvé, ce qui y met fin (une attaque ; un bruit ou un sort verbal, laissés au jeu).
- **Chercher, étudier, influencer** : les compétences permises pour chacune.
- **Influencer** : la difficulté (15, ou l'intelligence de la cible si elle est plus haute), l'avantage contre une créature charmée. L'attitude de la cible et le délai avant un nouvel essai ne sont pas appliqués.
- **Aider** : la maîtrise exigée pour aider à un test, la distance de 5 pieds pour une attaque (laissée au jeu), la fin au début du prochain tour de qui aide.
- **Se tenir prêt** : la fin au début du prochain tour, le déclencheur que l'on peut ignorer sans perdre l'action préparée, le déplacement limité à la vitesse.
- **Se désengager** : l'effet jusqu'à la fin du tour en cours.
- **Foncer et Esquiver** : la vitesse ajoutée ; ce que donne l'esquive, et quand elle cesse (neutralisé, vitesse à 0).

**Les attaques** (`combat`, `equipment`)

- **À mains nues** : 1 + la force en dégâts, la maîtrise pour tous, l'allonge de 5 pieds.
- **Empoigner et bousculer** : la difficulté (8 + force + maîtrise), la sauvegarde de force ou de dextérité au choix de la cible, la main libre, une taille de plus au maximum, les 5 pieds ou à terre.
- **La fin d'une empoignade** : l'action et le test d'athlétisme ou d'acrobaties pour s'échapper, l'auteur neutralisé, la distance (laissée au jeu).
- **Les armes improvisées** : 1d4, sans la maîtrise, une portée de 20/60 pieds.

**Les créatures et leur milieu** (`combat`, `character`), écrits d'après un résumé du glossaire en ligne, pas d'après son texte exact

- **Les vitesses spéciales** : passer de l'une à l'autre, le surcoût pour grimper et nager, ce qui fait tomber une créature en vol, ce que `hover` empêche.
- **Le saut** : les distances, l'élan de 10 pieds, le test de difficulté 10 à la réception en terrain difficile. Franchir un obstacle (athlétisme, difficulté 10) n'est pas appliqué.
- **La chute** : 1d6 tous les 10 pieds, 20d6 au plus, et le plongeon (réaction, difficulté 15).
- **Les sens** : ce que voient la vision aveugle et la vision véritable.
- **Le retour d'un mort** : un niveau d'épuisement en moins, et les effets qui durent encore.

**La création** (`character`, `srd`)

- **Les maîtrises gagnées en se multiclassant**, classe par classe : absentes de la copie locale, écrites de mémoire.
- **La table d'expérience** : seuls les niveaux 1, 10 et 20 sont dans la copie locale.
- **Les prérequis des dons** « capacité Incantation » : la magie de pacte de l'occultiste ne compte pas.

**La carte** (`space`), d'après le SRD et un résumé du glossaire en ligne

- **Les zones d'effet** : la forme de chacune, si l'origine en fait partie, l'origine derrière un obstacle (laissée au jeu).
- **La téléportation** : la place libre la plus proche quand la destination est prise ; ce que devient le cavalier d'une monture téléportée.
- **Les sens** : la vision dans le noir, la perception des vibrations ; la vision véritable dans une lumière faible.
- **Le passage étroit** : un terrain difficile pour une taille de trop.
- **L'esquive** ne compte pas contre un attaquant que l'on ne voit pas.

**Les choix d'interprétation**, où le texte est connu mais ne tranche pas

- **Le grimoire** coûte le prix d'un livre : le SRD n'en donne pas.
- **Un paiement** se fait avec les petites pièces d'abord, et la monnaie revient en or, argent et cuivre.
- **Les matériaux d'un objet fabriqué** se paient en pièces, au moment de le faire.
- **`nick`** ne compte que si la seconde arme, celle de l'attaque supplémentaire, a cette botte.
- **Foncer** ajoute la vitesse de chaque mode utilisé, quand un tour en mêle plusieurs.
- **La vision aveugle** annule aussi les effets de l'aveuglement sur les attaques, dans sa portée.
- **Sous l'eau**, une attaque à mains nues n'est pas gênée, n'étant pas faite avec une arme. Un tir l'est si l'attaquant ou la cible est sous l'eau.
- **Un cavalier mis à terre** qui réussit sa sauvegarde reste en selle, à terre. Poussé, il quitte sa monture.
- **Une monture qui meurt ou s'évanouit** laisse son cavalier debout, sans sauvegarde.
- **L'abri se mesure de coin à coin** : un demi-abri pour une ou deux lignes coupées, trois quarts pour trois.
- **Une case est dans une zone** si son centre y est.
- **Tirer à côté d'un ennemi** : tous comptent sur la carte, et pas seulement la cible.
- **Une monture qui se déplace** provoque pour elle-même, pas pour son cavalier.
- **`loading`** : la limite se compte par arme, et non pour toutes les armes à recharger d'une même action.
- **Le matériel, les poisons et les maladies** (`srd`, `combat`) :
  - l'huile versée sur une créature brûle une fois, puis a disparu ; ses 5 dégâts ne sont pas réduits par une sauvegarde ;
  - la chaîne du piège de chasse retient sur place, au lieu de laisser 3 pieds ;
  - une munition empoisonnée est tirée en premier, et se perd qu'elle touche ou non ;
  - un jour de maladie se compte à l'aube, comme les 24 heures de la teinture pâle.
- **Les repos** (`combat`) :
  - un repos long interrompu se reprend dans l'heure ; l'heure de repos exigée pour le repos court se compte depuis la dernière reprise ;
  - ce qu'annonce la fin d'un repos long (une sauvegarde contre une maladie) passe avant l'épuisement retiré ;
  - un dé de vie réduit de moitié peut ne rien rendre ;
  - des soins ne réveillent pas un dormeur ;
  - l'inspiration héroïque peut relancer un dé de vie.
- **Les traits et les dons** (`srd/traits`) :
  - un coup critique double aussi le dé de feu ou de froid du goliath ;
  - l'endurance de pierre se soustrait après la moitié d'une sauvegarde, et avant la résistance ;
  - la chance du halfelin est automatique, et ne relance que le dé qui a fait 1 ;
  - passer par l'espace d'une créature plus grande demande au moins une taille d'écart ;
  - être derrière une créature plus grande, c'est l'avoir sur la ligne droite entre les deux milieux ;
  - la Faveur du destin se propose après le jet, seulement si elle peut changer le résultat ;
  - se téléporter après l'action Attaquer (à tout moment du tour, le « juste après » étant laissé au jeu) fait perdre les attaques qui restent ;
  - une attaque garde l'avantage de l'invisibilité donnée par l'esprit nocturne, puis y met fin.

## Déscopé pour l'instant

- La publication des packages sur npm. Les dépôts restent liés par leurs clones voisins.
- Les règles de 2014, et le contenu hors du SRD.
- Une application de jeu (table virtuelle, fiche en ligne) : ce dépôt fournit les règles, une application viendrait au-dessus.
