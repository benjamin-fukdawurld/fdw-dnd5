# Roadmap

Ce qui reste à faire, dans l'ordre. Ce qui est fait est au [journal](journal.md).

Les règles s'appuient sur `fdw-kit` et `fdw-tgk`, qui avancent d'abord (leurs propres roadmaps).

## Lot 1 : `core`

Le package `@fdw-dnd5/core`, la base commune des domaines. Son design est à écrire (`specs/design/core.md`) avant le code, avec la place des dés : leur gestion existe déjà mais n'est pas dans ce dépôt.

Avec lui : la référence d'API (`starlight-typedoc`) et le composant `Example` des tutoriels, comme dans `fdw-kit`.

Dès que le code de `core` importe un package lié : reprendre de `fdw-tgk` la règle ESLint `local/linked-dependencies` (`tools/eslint`), étendue à `@fdw-tgk/*`. Sans elle, un package `@fdw-kit/*` ou `@fdw-tgk/*` importé mais absent du `package.json` n'est pas signalé, car Nx ne voit pas les packages liés hors du dépôt.

## Lot 2 : les domaines

`character`, `equipment`, `combat` : un design, un package et un tutoriel chacun.

## Lot 3 : publier

Les packages sur npm, après ceux de `fdw-kit` et `fdw-tgk`, et la documentation sur GitHub Pages.
