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
| 11  | Les classes                                | `classes`, `srd`   |           |
| 12  | Les monstres et les rencontres             | `monsters`, `srd`  |           |
| 13  | Les objets magiques                        | `equipment`, `srd` |           |
| 14  | L'exploration et les interactions sociales | `adventure`        |           |
| 15  | La campagne                                | `campaign`         | tous      |

Les noms des nouveaux packages sont provisoires : le design de chaque lot les fixe. Un lot découpé en étapes livre chacune d'elles en entier, avec ses tests et sa documentation.

## Lot 11 : les classes

- Le moteur : les tables de progression, les capacités par niveau, la sous-classe, les choix à faire et à refaire. Les maîtrises, les dons et le style de combat de chaque classe sont déjà dans `srd/classes`.
- Les sorts de chaque classe à la création, avec le choix `spell` qui existe déjà : combien, de quel niveau, et quand en changer.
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
- Ce qui baisse une caractéristique jusqu'à la fin d'un repos long. Le maximum de points de vie baisse déjà (`wither`, dans `combat`).
- L'incantation des monstres, les groupes de monstres et leur initiative.
- Le budget d'expérience d'une rencontre et sa difficulté.
- Les invocations, les compagnons, les métamorphoses et la forme sauvage, avec la capacité laissée en attente par le lot 11.
- Les sorts qui font apparaître ou changent une créature, et n'ont pour l'instant que leur texte :
  - niveaux 1 à 3 : Appel de familier, Appel de destrier, Monture fantôme, Animation des morts, Serviteur invisible et Disque flottant ;
  - niveaux 4 à 6 : Insecte géant, Animation d'objets, Convocation de dragon, Éveil, Création de mort-vivant et Allié planaire ;
  - niveaux 7 à 9 : Simulacre, et le zombie de Doigt de mort ;
  - les formes de Métamorphose, de Formes animales, de Changement de forme et de Métamorphose suprême.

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
- Les objets et les structures : la classe d'armure, les points de vie, les portes et les serrures. Y compris couper un filet (CA 10, 5 points de vie) et lancer une fiole sur un objet. Y compris aussi les murs nés d'un sort (Mur de pierre, Mur de glace) : leurs points de vie et leurs brèches.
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

- **Se cacher** : la difficulté de 15, l'état invisible, le total comme difficulté pour être trouvé, ce qui y met fin (une attaque, un sort verbal ; un bruit, laissé au jeu).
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
- **La magie** (`magic`, `combat`) :
  - les demi-niveaux du paladin et du rôdeur s'additionnent, puis s'arrondissent une seule fois au supérieur ;
  - les projectiles qui touchent une même créature sont une seule blessure, donc une seule sauvegarde de concentration ;
  - la concentration finit avec le dernier effet qu'elle tenait sur une créature ;
  - un sort contré perd son utilisation gratuite, la règle n'épargnant que l'emplacement ;
  - une incantation longue ne peut être contrée qu'à sa dernière action ;
  - un lanceur dont le sort est contré ne peut pas contrer en retour avec un emplacement, le sien étant déjà engagé ;
  - la dissipation met fin au sort sur sa seule cible, et à la zone qui suit cette cible ;
  - un rituel en combat prend 100 actions Magie.
- **Les sorts des niveaux 0 à 3** (`srd/spells`) :
  - une créature charmée ne l'est plus dès qu'elle subit des dégâts, d'où qu'ils viennent ;
  - Lien de protection inflige au lanceur les mêmes types de dégâts, que ses résistances réduisent, et vérifie la distance quand la cible est blessée ou à la fin d'un tour ;
  - Amélioration de caractéristique et Apaisement des émotions font le même choix pour toutes leurs cibles ;
  - Clignotement laisse la créature sur sa case, hors d'atteinte ;
  - Rayon affaiblissant garde sa concentration jusqu'au prochain tour du lanceur, même si la cible résiste ;
  - les lumières dansantes sont une seule zone de 10 pieds, et Invocation d'animaux un carré de 30 pieds ;
  - Sphère de feu traverse les créatures au lieu de s'arrêter à la première ;
  - Croissance végétale ne fait qu'un terrain difficile, et Bourrasque ne compte pas le surcoût pour avancer contre elle ;
  - Glyphe de protection est une zone qui attend : le jeu dit quand elle se déclenche ;
  - sont laissés au jeu : la place de l'arme spirituelle et du nuage de l'Appel de la foudre, la fuite qu'imposent Peur et Murmures dissonants, la position connue par Pointe mentale, la perception passive de Discours captivant, le repos court de Prière de guérison.
- **Les sorts des niveaux 7 à 9** (`srd/spells`) :
  - Aversion/attirance vise un type de créature, a le lanceur pour source, et ne donne pas de répit après une sauvegarde réussie ;
  - Arrêt du temps est une suite de tours, où le lanceur est désengagé ;
  - qui vole échappe à Inversion de la gravité ;
  - Boule de feu à retardement explose aussi quand on la dissipe ;
  - la lumière du Mur prismatique part de son origine seulement ;
  - une créature gigantesque réussit toujours contre la vague d'un Tsunami, après son apparition ;
  - un second Souhait fait sous tension n'inflige pas de dégâts par lui-même.
- **La magie sur la carte** (`space`, `magic`, `srd`) :
  - l'obscurité magique cache des deux côtés, comme une brume, et arrête aussi la lumière qui en part ;
  - une zone que l'on déplace entre dans l'espace de tous ceux qu'elle traverse, en ligne droite ;
  - un mur d'un pied d'épaisseur prend une rangée de cases ;
  - les Esprits gardiens n'agissent pas quand ils apparaissent, mais à l'entrée et à la fin d'un tour ;
  - un saut passe au-dessus de ce qui est au sol, et à travers le reste ;
  - tomber à terre dans une zone arrête le déplacement, qui peut reprendre en rampant.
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
