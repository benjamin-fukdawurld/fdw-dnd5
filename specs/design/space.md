# `@fdw-dnd5/space`

Statut : implémenté le 30 décembre 2026 (lot 6), complété le même jour pour les traits des espèces (lot 7), puis pour la lanterne sourde (lot 8, étape 2).

La carte d'un combat : les positions, et tout ce que [`combat`](combat.md) demande sinon au jeu. Le package pose les règles de D&D sur [`@fdw-tgk/grid`](https://github.com/benjamin-fukdawurld/fdw-tgk).

**Hors périmètre** :

- les zones qui durent, comme un nuage de brume (lot 9, avec la concentration) ; le jeu peut déjà changer les cases (`withTile`) ;
- l'obscurité magique, que la vision dans le noir ne perce pas (lot 9) ; une case `obscured: 'heavily'` en tient lieu ;
- les murs moins hauts que le plafond, ceux entre deux cases, et la chute d'une créature au bord d'un vide ;
- le choix d'un chemin qui évite les attaques d'opportunité ;
- une carte hors combat (lot 14).

## L'API

```ts
interface SpaceState extends CombatState {
  space: { grid: Grid<Terrain>; tokens; ambient; lights };
}

class Space<C extends SpaceState> {
  constructor(combat: Combat<C>, { opportunity }?);
  begin(combatants, battlefield, situations?);
  move(ctx, id, path, { movement, dragging }?): Promise<Moved>;
  jump(ctx, id, to, { running, situation }?): Promise<Moved & { landing }>;
  teleport(ctx, id, to, { within, sight }?);
  (fall, mount, dismount, put);
  (attack, grapple, shove, help, firstAid, hide, search);
}

// Sur l'état, sans rien changer :
(createBattlefield, tokenOf, areaOf, distanceBetween, fitAt);
(occupantsAt, isFree, closestPlace);
(canPass, canStep, stepTo, findRoute, squaresInReach);
(isShaded, viewOfArea, isBehindLarger);
(coverFrom, lightAt, viewOf, sees, perceives, watchersOf);
(lineOfAttack, sightSituation, coverSituation);
(centerOf, aim, squaresIn, creaturesIn);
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
