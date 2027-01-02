# `@fdw-dnd5/srd`

Statut : commencé le 29 décembre 2026 (lot 5, étape 2) par les armes, les armures et les boucliers. Complété le 30 décembre 2026 (lot 7) par ce qui fait un personnage, puis par ce que font ses traits et ses dons en combat ; et le même jour (lot 8, étape 1) par tout ce qui s'achète, puis (étape 2) par ce que font le matériel, les poisons et les maladies magiques, et (étape 3) par les traits qui changent un repos. Le lot 9 y ajoute `spells`, les 25 premiers sorts, et ceux des lignages et d'Initié à la magie. Le lot 10, étape 1, le complète jusqu'au niveau 3, avec `spell-texts`, l'étape 2 (le 31 décembre 2026) jusqu'au niveau 6, et l'étape 3 (le 1er janvier 2027) jusqu'au niveau 9.

Le contenu du SRD 5.2.1, en données simples pour les packages de règles, avec du code là où les données ne suffisent pas (`traits`, `gear`, `contagions`).

**Hors périmètre** : les règles elles-mêmes, le contenu des livres hors du SRD, les prix d'une auberge et des services (lot 15), les capacités des classes (lot 11), les sorts des niveaux 4 à 9 (lot 10, étapes 2 et 3).

## L'API

```ts
// @fdw-dnd5/srd/weapons
const WEAPONS: { club: Weapon; … }; // les 38 armes
const WEAPON_NAMES: Record<WeaponId, { en: string; fr: string }>;

// @fdw-dnd5/srd/armors
const ARMORS: { 'leather-armor': Armor; … }; // les 12 armures
const SHIELDS: { shield: Shield };
const ARMOR_NAMES: Record<ArmorId | ShieldId, { en: string; fr: string }>;

// @fdw-dnd5/srd/species, backgrounds, classes, feats, tools
const SPECIES: { dwarf: Species; … }; // 9 espèces
const BACKGROUNDS; // 4 historiques
const CLASSES; // 12 classes : maîtrises et niveaux qui donnent un don
const FEATS; // 17 dons
const TOOLS; // 37 outils, et toolsOf(category)
// chacun avec ses noms : SPECIES_NAMES, TRAIT_NAMES…

// @fdw-dnd5/srd/languages
(STANDARD_LANGUAGES, RARE_LANGUAGES, LANGUAGE_NAMES);

// @fdw-dnd5/srd/items
const ITEMS: Record<ItemId, Item>; // les armes, armures et outils compris
const ITEM_NAMES;

// @fdw-dnd5/srd/mounts
(MOUNTS, LAND_VEHICLES, SHIPS, MOUNT_NAMES);

// @fdw-dnd5/srd/catalog
const CATALOG: Catalog; // le tout, pour resolveBuild

// @fdw-dnd5/srd/traits
const TRAITS: Traits; // pour combatantOf et new Combat
(breathe, spreadWings, senseStone, growLarge, cloudsJaunt);
(adrenalineRush, blinkSteps, mergeWithShadows); // (combat, ctx, id)

// @fdw-dnd5/srd/gear
const GEAR: Traits;
(LIGHTS, TORCH, HEALERS_KIT, healersKits);
(drinkPotion, drinkAntitoxin, useHealersKit, throwFlask, throwNet);
(bind, escapeBond, springTrap, crossSpill); // (combat, ctx, id, …)

// @fdw-dnd5/srd/spills
const SPILLS: AreaDefinition[]; // pour space.areas.register
(spill, lightOil); // (space, ctx, …)

// @fdw-dnd5/srd/poisons
(POISONS, POISON_NAMES); // les 14 du SRD et le poison simple

// @fdw-dnd5/srd/contagions
const CONTAGIONS: Traits; // 3 maladies, et CONTAGION_NAMES
(contract, infect, recuperate, applyOintment, cureContagion);

// @fdw-dnd5/srd/spells
const SPELLS: Record<SpellId, Spell>; // les 339 sorts, et SPELL_NAMES
hasten(ctx, combat, id, act); // l'action de plus de Hâte
wish(ctx, magic, id, spell, { request?, source?, slot? }?); // reproduit un sort
wishToll(roller): { days; lost }; // ce que coûte tout autre souhait
teleportAway(ctx, combat, ids, familiarity): Promise<Result<Arrival>>;

// @fdw-dnd5/srd/spell-texts
const SPELL_TEXTS: Partial<Record<SpellId, string>>; // en anglais

// @fdw-dnd5/srd
const ATTRIBUTION: string;
```

## Les décisions

- **Une entrée par domaine**, et rien d'autre que l'attribution à la racine : un jeu ne charge pas tous les monstres pour une épée.
- **Aucun package de règles n'en dépend.** Seuls la documentation et les jeux l'importent.
- **Les noms sont à côté des objets**, pas dedans : `Weapon` reste ce dont les règles ont besoin, et le nom n'entre pas dans l'état d'un combat.
- **Les identifiants sont ceux du SRD** en anglais, en minuscules et avec des tirets. Ils servent aussi à `training.weapons` et `training.masteries`.
- **Les noms français sont les nôtres** : le SRD français n'est pas dans la copie locale.
- **L'attribution est exportée**, car la licence demande au jeu de la montrer. Elle est aussi dans le `README.md`.
- **Les données viennent de la copie locale** du SRD, converties une fois par un script jetable. Les tests vérifient le nombre par catégorie et la cohérence de chaque objet.
- **`catalog` réunit ce qui fait un personnage**, dans sa propre entrée : qui ne veut que les armes ne charge pas le reste.
- **Une option qui est aussi un trait porte son nom** (`drow`, `clouds-jaunt`) : la fiche la retrouve dans `features`.
- **Les classes n'ont que leurs bases** : le dé de vie, les maîtrises, les dons et le style de combat. Le lot 11 ajoute leurs capacités au même endroit.
- **`traits`, `gear`, `spills` et `contagions` sont les seules entrées qui ont du code** et chargent `combat`. Les autres restent des données : qui ne veut que les armes ne charge pas le combat.
- **Trois façons d'agir.** Ce qui aide toujours agit tout seul. Ce qui se dépense au moment d'un jet se demande à `decide`. Ce que le joueur fait à son tour est une fonction.
- **Une utilisation gratuite est un `choice` à une seule option**, la créature concernée ; `null` décline. Une réaction est une `reaction`. Aucune nouvelle sorte de question.
- **Rien n'est demandé pour rien** : ni sans utilisation, ni quand la réponse ne changerait pas le résultat. La Faveur du destin ne se propose que si 2d4 peuvent suffire, et dans le seul sens utile.
- **La chance du halfelin passe avant l'inspiration héroïque**, qui ne se dépense donc pas sur un 1 déjà relancé.
- **Le dé de feu ou de froid du goliath s'ajoute aux dégâts de l'attaque**, au lieu d'en être d'autres : une cible à terre ne rate pas deux sauvegardes contre la mort pour un seul coup.
- **Les téléportations se paient ici et se font sur la carte** : `traits` ne charge pas `space`.
- **Savoir s'il y a de la pierre** sous un nain reste au jeu.
- **`items` reprend les identifiants** de `weapons`, `armors` et `tools`, et leur donne un prix et un poids. `Weapon` et `Armor` n'en ont pas : un combat n'en a pas besoin.
- **Une monture n'est pas un objet** : on la paie avec `pay`, mais on ne la met pas dans un sac.
- **L'équipement de départ est un choix comme un autre** de l'historique et de la classe (`equipment`), avec ses propres choix quand le SRD laisse la variante ouverte.
- **Le texte de référence est le PDF officiel du SRD 5.2.1.** Il corrige la copie locale : les jeux se testent avec la sagesse, l'herboriste fabrique aussi la bougie et la trousse de soins.
- **Le matériel ne touche pas à l'inventaire** : `combat` ne le connaît pas. Le jeu retire l'objet une fois l'action réussie.
- **Ce qui est au sol n'a pas de place** : le jeu, qui sait où sont les chausse-trapes, appelle `crossSpill` quand une créature y entre. Avec une carte, `spills` le fait : c'est la seule entrée qui charge `space`.
- **Couper une corde ou un filet revient au jeu**, qui met fin à l'effet : attaquer un objet est au lot 14.
- **Une distance inconnue vaut 5 pieds**, pas 0 : sinon, toute créature serait à portée d'une vision aveugle de 0 pied.
- **Une journée de maladie se compte à l'aube** (`happen`), et non en secondes : le jeu n'a pas d'horloge avant le lot 14.
- **La peste des égouts pose `restless`** quand elle se déclare, et `combat` sait ce que cela change à un repos.
- **L'inspiration de l'humain agit à `long-rest`.** S'il l'a déjà, il peut la donner à un autre personnage (qui a des classes) présent dans `outside`.
- **Les malédictions et la possession démoniaque ne sont pas ici** : elles dépendent d'objets magiques et de sorts (lots 10 et 13).
- **Un fichier par niveau de sort** (`src/lib/spells`), réunis dans `spells` : un seul catalogue pour le jeu, des fichiers lisibles pour nous. Ce que plusieurs sorts partagent (un choix par type de dégâts, par caractéristique) est dans `shared`.
- **Le code d'un sort est à côté de ses données**, dans sa `definition` : une quarantaine seulement en ont une.
- **Un sort que les règles ne savent pas jouer a son texte**, dans une entrée à part : un jeu qui a les siens ne le charge pas. Ceux qui laissent seulement une partie au jeu l'ont aussi. Un test liste les sorts sans aucun automatisme, et vérifie que chacun a son texte.
- **Les textes sont en anglais**, tels que le SRD les publie. Il n'a pas de version française, et une traduction de notre main se lirait comme la règle.
- **La Faveur de rappel de sort est un modificateur** (`recallsSlots`), que lit l'incantation : seule `magic` sait quel emplacement est dépensé.
- **Le sort mineur que le haut-elfe change après un repos long** est laissé au jeu.

Des choix d'interprétation des sorts des niveaux 4 à 6 :

- **Festin des héros** touche 12 créatures à 10 pieds. Chacune lance ses propres 2d10.
- **Sanctification** : les types choisis sont ceux qu'elle tient dehors. Son effet supplémentaire touche tout le monde, sauf ceux que le lanceur épargne.
- **Invocation d'élémentaires mineurs** ne renforce que les coups du lanceur contre qui est dans la zone. Le type se demande à chaque coup.
- **Réincarnation** ramène à 1 point de vie ; l'espèce tirée au sort revient au jeu.
- **Mur de pierre et Pétrification** : ce qui devient permanent est laissé au jeu.
- **Dissipation du mal et du bien** met fin à tout charme et à toute peur, sans chercher d'où ils viennent.
- **La main puissante** pousse dans la direction opposée au lanceur, et non à la main, qui n'a pas de place sur la carte.
- **Mythes et légendes** : toute sa composante, 450 po, est consommée.
- **Le texte de Télékinésie est coupé** dans le PDF officiel. Le nôtre l'est au même endroit.

Des choix d'interprétation des sorts des niveaux 7 à 9 :

- **Aversion/attirance** : la source de la peur ou du charme est le lanceur, et le « genre » de créature est un type. Une minute de répit après une sauvegarde réussie n'est pas suivie.
- **Arrêt du temps** est une suite de tours, et non un temps arrêté : le lanceur y est désengagé, et le sort finit dès qu'il agit sur quelqu'un d'autre.
- **Inversion de la gravité** : qui vole n'est pas emporté. Qui réussit sa sauvegarde s'est retenu, et reste au sol.
- **Boule de feu à retardement** explose aussi quand on la dissipe ou que la concentration est perdue : le texte dit « quand le sort finit ».
- **Mur prismatique** : sa lumière part de son origine. Le lanceur et ceux qu'il épargne le traversent sans rien subir.
- **Tsunami** : une créature gigantesque réussit toujours les sauvegardes qui suivent l'apparition, car le texte ne vise que les tailles plus petites.
- **Souhait** : un second souhait fait sous la tension du premier n'inflige pas de dégâts par lui-même ; les sorts lancés ensuite, si. Ce que le souhait reproduit n'a ni temps d'incantation ni composante.
- **Téléportation** rend où l'on arrive, et le jeu déplace les voyageurs : la destination n'est presque jamais sur la carte du combat.
- **Formes animales, Changement de forme et Métamorphose suprême** ont leur durée et leur cible ; les formes attendent le lot 12.
