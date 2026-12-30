---
title: Carte
description: Les positions, le déplacement, les abris, la lumière et les zones d'effet, avec @fdw-dnd5/space.
sidebar:
  order: 8
---

`@fdw-dnd5/space` place un [combat](/fdw-dnd5/fr/guides/combat/) sur une carte à cases de 5 pieds. Il calcule ce que `combat` demande sinon à votre jeu : les distances, les abris, qui voit qui, qui peut frapper une créature qui s'enfuit. Il est facultatif.

## Préparer une carte

```ts
const { grid, marks } = parseGrid<Terrain>(
  `
    #######
    #m.~.o#
    #######
  `,
  { '#': { solid: true }, '~': { difficult: true } },
);
const battlefield = createBattlefield({
  grid,
  ambient: 'dim', // 'bright' par défaut
  lights: { torch: { at: 'mira', bright: 20, dim: 20 } },
  tokens: {
    mira: { ...marks['m'][0], side: 'heroes' },
    orc: { ...marks['o'][0], side: 'monsters' },
  },
});

const combat = new Combat<SpaceState>(roller, { decide });
const space = new Space(combat);
const { state } = await space.begin([mira, orc], battlefield);
```

`parseGrid` vient de [`@fdw-tgk/grid`](https://benjamin-fukdawurld.github.io/fdw-tgk/fr/guides/grid/). La carte est dans `state.space` : une donnée simple, qu'une action refusée défait comme le reste.

Chaque créature du combat a un pion (`token`). Une grande créature est placée par sa première case, en haut à gauche. Celles du même `side` sont alliées ; sans camp, une créature est l'ennemie de toutes.

Une case peut être :

| Champ       | Effet                                                                                  |
| ----------- | -------------------------------------------------------------------------------------- |
| `solid`     | Un mur, jusqu'au plafond                                                               |
| `opaque`    | Cache ce qui est derrière, sans arrêter personne                                       |
| `difficult` | Chaque pied en coûte un de plus, sauf en vol                                           |
| `cover`     | `'half'` ou `'three-quarters'`, l'abri de qui est derrière                             |
| `obscured`  | `'lightly'` ou `'heavily'`, par la brume ou le feuillage                               |
| `opening`   | La plus grande taille qui passe librement ; celle juste au-dessus se glisse avec peine |

## Jouer sur la carte

`space` a les actions qui dépendent des positions. Elles remplacent celles de `combat`, sans la `distance`, le `cover` ni `unseen`. Les autres restent sur `combat`.

| Méthode                                          | Ce que la carte ajoute                                                                                         |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `attack(ctx, request)`                           | La distance, l'abri, la lumière, tout ennemi à côté d'un tireur                                                |
| `grapple`, `shove`                               | La distance ; une créature poussée se déplace                                                                  |
| `move(ctx, id, path, { movement, dragging })`    | Voir [plus bas](#se-déplacer)                                                                                  |
| `jump(ctx, id, to, { running })`                 | Un saut en longueur, en ligne droite                                                                           |
| `mount(ctx, id, mount)`, `dismount(ctx, id, to)` | À 5 pieds au plus ; le cavalier se déplace ensuite avec sa monture                                             |
| `help`, `firstAid`                               | À 5 pieds au plus                                                                                              |
| `hide(ctx, id)`                                  | Refusé avec `combat.in-sight` quand un ennemi voit la créature                                                 |
| `search(ctx, id, { skill, target })`             | Plus dur dans une lumière faible, raté quand on ne voit rien ; `sight: false` pour tendre l'oreille            |
| `teleport(ctx, id, to, { within, sight })`       | Vers la place libre la plus proche, sans provoquer personne ; à `within` pieds au plus, et en vue avec `sight` |
| `fall(ctx, id, { to })`                          | De sa hauteur (`elevation`) jusqu'au sol, ou jusqu'à `to`                                                      |
| `put(ctx, id, place)`                            | Déplace une créature, sans aucune règle                                                                        |

`combat.push(ctx, id, by, feet, { pull })`, et les bottes qui l'utilisent, déplacent la créature d'elles-mêmes : droit à l'opposé de `by`, une créature ou un point, jusqu'à ce que quelque chose l'arrête.

Sur la carte, une empoignade finit aussi quand les deux sont à plus de 5 pieds, ou à plus que le `reach` des données de l'effet.

`combat.resize` fait grandir une créature si la place le permet, au besoin en la décalant ; sinon, `combat.no-room`.

## Se déplacer

```ts
const route = findRoute(ctx.value, 'mira', { x: 4, y: 1 });
if (route) {
  const { path, attacks, refusal } = await space.move(ctx, 'mira', route.path);
}
```

`findRoute` donne le chemin le moins cher vers une case, `squaresInReach` toutes celles où une créature peut encore finir son déplacement. Un chemin peut aussi venir du joueur, case par case.

- Un chemin impossible est refusé en entier : `combat.blocked` par un mur, `combat.occupied` par une créature, `combat.no-movement`…
- **Les attaques d'opportunité** sont proposées en route aux ennemis qui voient la créature quitter leur allonge. Si l'une d'elles l'arrête, `path` dit jusqu'où elle est allée, et `refusal` pourquoi. Ce qui est fait reste fait.
- **Les autres créatures** : on traverse l'espace d'un allié, d'une créature neutralisée ou de taille TP, ou qui a deux tailles d'écart, mais on n'y reste pas. Un halfelin traverse aussi celui de toute créature plus grande. Qui finit quand même son tour dans l'espace d'une autre tombe à terre.
- **Une grande créature** se glisse dans un couloir fait pour la taille en dessous, comme dans un terrain difficile.
- **En l'air**, un pas peut aussi monter ou descendre de 5 pieds : `{ x, y, elevation }`. Votre jeu fait tomber une créature quand `staysAloft` est faux.

Un ennemi frappe avec la première arme qui atteint sa cible, sinon à mains nues. Pour choisir : `new Space(combat, { opportunity: (weapons, attacker) => weapons[0] })`.

## Les abris et la vue

| Fonction                           | Réponse                                                                            |
| ---------------------------------- | ---------------------------------------------------------------------------------- |
| `distanceBetween(state, a, b)`     | En pieds, comptés en cases                                                         |
| `coverFrom(state, origin, target)` | Depuis une créature ou un point : `null`, `'half'`, `'three-quarters'`, `'total'`  |
| `lightAt(state, cell)`             | `'bright'`, `'dim'` ou `'dark'`                                                    |
| `viewOf(state, seer, target)`      | `'clear'`, `'dim'` ou `null`, avec la lumière, la brume, les murs et les sens      |
| `sees(state, seer, target)`        | La même chose, avec les conditions : aveuglé, invisible                            |
| `perceives(state, seer, target)`   | Elle la voit, ou la sent par le sol avec `tremorsense` (perception des vibrations) |
| `watchersOf(state, id)`            | Les ennemis qui empêchent une créature de se cacher                                |

**Les abris.** Des lignes vont d'un coin de l'attaquant aux quatre coins d'une case de la cible ; l'attaquant a le meilleur coin. Les murs donnent un demi-abri quand ils coupent une ou deux lignes, trois quarts pour trois, total pour toutes. Un muret ou une créature sur le passage donne le sien.

**La lumière.** Elle va tout autour, ou en cône avec une `direction`, comme une lanterne sourde. Le [guide du matériel](/fdw-dnd5/fr/guides/gear/#les-lumières) a celles du SRD.

**La vue.** La vision dans le noir rend l'obscurité faible, et la lumière faible vive, dans sa portée. La vision aveugle et la vision véritable se passent de lumière. Un halfelin peut aussi se cacher quand une créature plus grande est sur la ligne droite entre lui et qui le regarde. Dans le noir, attaquer qui l'on ne voit pas donne un désavantage, et attaquer sans être vu, un avantage.

## Les zones d'effet

```ts
const cone = {
  shape: 'cone',
  length: 15,
  ...aim(ctx.value, 'mira', 'orc'), // depuis le bord de son espace
};
for (const { id, cover } of creaturesIn(ctx.value, cone)) {
  const situation = { difficulty: 13, ...coverSituation(cover) };
  // une sauvegarde de dextérité, puis les dégâts
}
```

| Forme       | Mesures, en pieds  | Depuis                                  |
| ----------- | ------------------ | --------------------------------------- |
| `sphere`    | `radius`           | `origin`, `elevation`                   |
| `cylinder`  | `radius`, `height` | `origin`, `elevation`                   |
| `cube`      | `size`             | Le milieu d'un côté, et une `direction` |
| `cone`      | `length`           | `origin` et `direction`                 |
| `line`      | `length`, `width`  | `origin` et `direction`                 |
| `emanation` | `distance`         | `from` : une créature, qui n'y est pas  |

Une `origin` est un point de la grille : `{ x: 3, y: 3 }` est un coin, `{ x: 3.5, y: 3.5 }` le centre d'une case. `centerOf(state, id)` donne celui d'une créature.

Une case est dans la zone quand son centre y est. Ce qui est derrière un abri total n'y est pas. `squaresIn` donne les cases, pour les afficher.
