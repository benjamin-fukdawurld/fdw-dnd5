# Plan de test des packages

Ce qui est vérifié, package par package, et ce qui manque. La stratégie : [README.md](README.md).

## Les packages

### `packages/core`

- **Vérifié** : les liens avec `@fdw-kit/pipeline` et `@fdw-tgk/turn`, construits dans les dépôts voisins.
- **Manques** : tout le reste, le package est vide.

## La couverture relevée

Écrite par `npm run coverage`, puis `npm run coverage:update`. Un tiret : pas de code à couvrir.

<!-- coverage:start -->

| Package       | Lines | Branches | Functions | Statements |
| ------------- | ----: | -------: | --------: | ---------: |
| packages/core |     – |        – |         – |          – |

<!-- coverage:end -->
