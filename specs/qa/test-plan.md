# Plan de test des packages

Ce qui est vérifié, package par package, et ce qui manque. La stratégie : [README.md](README.md).

## Les packages

### `packages/core`

- **Vérifié** : les modificateurs et le bonus de maîtrise à leurs paliers et hors bornes, les trois formes de test, avec et sans difficulté, l'avantage et le désavantage qui s'annulent, le 1 et le 20 naturels, la plage critique élargie, les résultats automatiques avant et après le jet, les effets placés avant, entre et après les deux étapes, les champs et les refus ajoutés par le jeu, le journal rejoué, les bonus et difficultés invalides.
- **Manques** : l'exécution dans un navigateur.

### `apps/docs`

- **Vérifié** : ce qu'affiche chaque exemple vivant des tutoriels (`src/examples/examples.spec.ts`), dont le lien avec `@fdw-tgk/turn`.
- **Manques** : le bouton « Exécuter » dans un navigateur.

## La couverture relevée

Écrite par `npm run coverage`, puis `npm run coverage:update`. Un tiret : pas de code à couvrir.

<!-- coverage:start -->

| Package       |   Lines | Branches | Functions | Statements |
| ------------- | ------: | -------: | --------: | ---------: |
| apps/docs     | 100.0 % |   66.7 % |   100.0 % |    100.0 % |
| packages/core | 100.0 % |  100.0 % |   100.0 % |    100.0 % |

<!-- coverage:end -->
