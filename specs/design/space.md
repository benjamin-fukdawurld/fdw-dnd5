# `@fdw-dnd5/space`

Statut : implémenté le 30 décembre 2026 (lot 6), complété le même jour pour les traits des espèces (lot 7), puis pour la lanterne sourde (lot 8, étape 2) et les zones qui durent (lot 9, étape 2). Le lot 10, étape 1, y ajoute la lumière d'un sort et les zones portées, l'étape 2 (le 31 décembre 2026) les murs nés d'un sort et les zones qui protègent ou dérivent, et l'étape 3 (le 1er janvier 2027) les cages, l'antimagie, les vagues et la gravité inversée.

La carte d'un combat : les positions, et tout ce que [`combat`](combat.md) demande sinon au jeu. Le package pose les règles de D&D sur [`@fdw-tgk/grid`](https://github.com/benjamin-fukdawurld/fdw-tgk).

**Hors périmètre** :

- une zone qui se déplace seule, ou qui part d'un objet (lot 10) ;
- les murs moins hauts que le plafond, ceux entre deux cases, et la chute d'une créature au bord d'un vide ;
- le choix d'un chemin qui évite les attaques d'opportunité ;
- une carte hors combat (lot 14).

## L'API

```ts
interface SpaceState extends CombatState {
  space: { grid: Grid<Terrain>; tokens; ambient; lights; areas; ceiling };
}

class Space<C extends SpaceState> {
  constructor(combat: Combat<C>, { opportunity }?);
  areas: Areas<C>;
  begin(combatants, battlefield, situations?);
  move(ctx, id, path, { movement, dragging }?): Promise<Moved>;
  jump(ctx, id, to, { running, situation }?): Promise<Moved & { landing }>;
  teleport(ctx, id, to, { within, sight }?);
  rise(ctx, id, feet); // tomber vers le haut
  expel(ctx, key); // hors d'une cage, qui est à cheval sur son bord
  (fall, mount, dismount, put);
  (attack, grapple, shove, help, firstAid, hide, search);
}

// Les zones qui durent :
class Areas<C extends SpaceState> {
  register(definition: AreaDefinition<C>); // on, limit, affect, sweeps, sweep
  add(ctx, input: AreaInput): string; // la clé, dans `space.areas`
  move(ctx, key, zone): Promise<void>;
  attach(ctx, key, { id, x, y } | null); // la zone suit une créature
  end(ctx, key);
  change(ctx, key, { until, terrain, light, effect });
  settle(ctx): Promise<void>; // agit sur qui est entré, et pour ce qui a fini
  (release, follow); // appelées par la carte
}

// Sur l'état, sans rien changer :
(createBattlefield, tokenOf, areaOf, distanceBetween, fitAt);
(occupantsAt, isFree, closestPlace);
(canPass, canStep, stepTo, findRoute, squaresInReach);
(isShaded, viewOfArea, isBehindLarger);
(coverFrom, lightAt, viewOf, sees, perceives, watchersOf);
(lineOfAttack, sightSituation, coverSituation);
(centerOf, aim, squaresIn, creaturesIn, isInZone);
(distanceToPoint, originFor, harassersOf, areaIn, areasAt);
isInAntimagic(state, id);
```

`combat` gagne ce qu'il faut pour cela : `placement` (ce que la carte fait d'une créature poussée ou désarçonnée), `unseen` dans une attaque, `movementCost`, `push` depuis un point ou vers lui, `action` pour les actions du jeu.

## Les décisions

- **La carte reste facultative.** `combat` ne dépend pas de `space` : il lui parle par `placement`, une interface qu'un jeu peut aussi écrire pour sa propre carte.
- **`Space` enveloppe `Combat`** et ne reprend que les actions où la position compte. Une sous-classe aurait obligé à garder `distance` facultative dans les types.
- **`move` n'est pas défait quand il s'arrête en route.** Les attaques d'opportunité ont eu lieu, et le chemin parcouru aussi. Ce qui se sait d'avance est refusé avant le premier pas, pour qu'un déplacement impossible ne provoque personne. Pour cela, le premier pas est répété à blanc.
- **Une case à la fois** : c'est ainsi que l'on sait quelle allonge on quitte, et quand.
- **Les distances se comptent en cases**, diagonales comprises, comme le veut la règle de la grille. Seules les formes rondes (sphère, cylindre, lumière) se mesurent en ligne droite, sinon ce seraient des carrés.
- **Une hauteur, mais une carte plate.** `elevation` compte dans les distances, l'occupation et les zones ; les murs montent jusqu'au plafond. C'est assez pour ce qui vole, sans une carte en trois dimensions.
- **Une case est dans une zone si son centre y est.** Le SRD ne tranche pas. Les bords d'un cube ou d'une ligne ne comptent que d'un côté : deux cases de large n'en font jamais trois.
- **L'abri se mesure de coin à coin**, une ou deux lignes coupées pour un demi-abri, trois pour trois quarts. Le SRD dit « la moitié de la cible » sans dire comment la mesurer.
- **Une créature dans une zone n'a jamais un abri total** : si elle y est, une ligne l'atteint. Il devient trois quarts.
- **La brume cache des deux côtés** : qui est dedans ne voit pas dehors.
- **`unseen` ne dit que la lumière et les obstacles.** Les conditions comptent déjà dans `combat` : l'aveuglement ne pèse pas deux fois.
- **Le passage étroit** est un terrain difficile, pour une taille de trop, comme dans l'édition de 2024. Elle n'a plus les pénalités de celle de 2014. Une grande créature y garde son carré entier, dont une partie est dans le mur.
- **Se cacher demande d'être hors de vue de tous les ennemis**, sans vérifier à part l'abri de trois quarts : qui n'est pas vu est derrière quelque chose, ou dans le noir.
- **Un cavalier a la place de sa monture** : ses distances et ses abris se mesurent depuis elle.
- **Une seule arme par attaque d'opportunité proposée**, choisie par le jeu (`opportunity`) : la question au joueur reste oui ou non.
- **Une créature traînée reste à 5 pieds**, à la place libre la plus proche de la sienne. S'il n'y en a pas, l'empoignade finit.
- **Une place manquante plante** (« is not on the map ») : une créature oubliée fausserait tout sans bruit.
- **Une créature qui grandit garde ses cases** : son espace s'étend d'un côté ou de l'autre, là où il y a la place. Sinon, le changement est refusé.
- **Être derrière une créature plus grande** (halfelin), c'est l'avoir sur la ligne droite entre les deux milieux. Quatre lignes de coin à coin ne seraient presque jamais toutes coupées par une seule créature.
- **Être dans l'ombre**, c'est n'avoir aucune case en pleine lumière.
- **Une lumière peut avoir une `direction`** : elle éclaire alors un cône, mesuré comme celui d'une zone d'effet.
- **Une zone qui dure est une donnée**, dans `space.areas`, et ce qu'elle fait est du code enregistré par son nom, comme pour un effet. Elle se sauvegarde et se défait avec le reste.
- **Ses cases sont gardées dans l'état.** Les recalculer à chaque regard coûterait trop cher, et le jeu les affiche. Elles ne changent que si la zone bouge : un mur abattu ensuite ne l'étend pas.
- **Qui est dedans est gardé aussi**, pour savoir qui vient d'entrer. `put` le recompte à chaque case : une créature poussée à travers une zone y est entrée, même si elle en est ressortie.
- **Entrer et agir sont deux temps.** `put` ne peut pas attendre une sauvegarde : il note l'entrée, et `settle` la résout, à la fin de chaque méthode de `space`, ou au plus tard à la fin du tour.
- **Apparaître n'est pas entrer.** Ce qui arrive à qui est déjà là revient à ce qui pose la zone.
- **La concentration passe par `placement.released`** : `combat` ne connaît toujours pas la carte. Dans l'autre sens, `end` met fin à la concentration.
- **L'obscurité magique est un écran**, comme la brume, que seule la vision véritable perce. Aucune lumière n'y entre ni n'en sort.
- **`dispels` est un niveau**, et non un nom de sort : Ténèbres et Lumière du jour suivent la même règle, chacune avec le sien.
- **La vue à travers une zone se compte à plat**, comme pour les murs. Être dedans tient compte des hauteurs, et un `square` ne touche que ce qui est au sol.
- **`beside` est une seconde zone**, où seule la fin d'un tour compte : c'est le côté qui brûle d'un mur de feu.
- **La lumière d'un sort a deux formes** : `sheds` sur une zone, autour de son origine, et `sheds` dans les modificateurs d'une créature. `lightAt` les ajoute aux `lights`, avec les mêmes murs. L'obscurité magique éteint les deux, selon leur niveau.
- **`follows` est à part de l'emanation** : la forme reste une sphère, avec son origine, qui se déplace avec la créature.
- **`step` est un moment de plus**, celui de Croissance d'épines : avancer d'une case dedans, ce qu'`enter` ne dit pas.
- **`binds` retire ce que la définition a posé** quand la créature sort : la toile ne retient que dedans.
- **Un mur né d'un sort est une zone `solid`**, et non une case changée : il finit avec le sort, et le terrain d'avant est toujours là. Il monte jusqu'au plafond, quelle que soit sa hauteur : la carte est plate pour les murs.
- **`clear` laisse voir au travers d'un mur**, sans laisser passer un sort : la vue et l'abri sont deux questions.
- **Les cases des autres zones sont refaites quand un mur né d'un sort apparaît ou finit**, et seulement alors : c'est la seule fois où ce qui les arrête change.
- **`shields` et `anchors` sont lus par qui lance ou téléporte.** `space` ne fait que les garder : elle ne connaît pas la magie.
- **`drifts` part de la source**, au début de son tour. Une zone qui dérive finit si elle passe sur qui elle tient dehors (`bars`).
- **Pousser qui est dans un mur (`clear`) préfère un côté, sans l'exiger** : s'il n'y a pas de place de ce côté, l'autre vaut mieux que rester dans la pierre.
- **Une cage (`closed`) est un bord, et non des cases** : elle arrête un pas ou une ligne qui le traverse. Dedans, rien ne change, et une `'cage'` laisse passer les lignes.
- **L'antimagie masque, sans rien finir** (`quells`) : la zone d'un sort garde ses cases et sa durée, et revient quand le champ s'en va. Ce qui n'a pas de niveau n'est pas de la magie.
- **`sweep` agit sur tous à la fois**, au tour de la source ou à la fin de la zone, là où `affect` agit sur une seule créature à son moment à elle.
- **Une zone qui a fini agit encore une fois** : `end` la retire aussitôt, et ce qu'elle fait attend `settle`, car une fin peut venir au milieu d'un jet.
- **Une vague est une ligne qui avance droit** (`carries`), le long de sa normale, et non loin de sa source : sinon elle tournerait.
- **Tomber vers le haut est une hauteur** (`rise`) : la créature y reste comme si elle volait. Le plafond (`ceiling`) est celui du champ de bataille, et n'existe que s'il est donné.
- **Une marche s'arrête quand une zone soulève ou emporte qui marche** : la suite du chemin n'est plus à côté.
