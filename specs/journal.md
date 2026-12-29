# Journal de bord

Ce qui a été fait, la date la plus récente en haut. Ce qui reste : [roadmap.md](roadmap.md).

## 29 décembre 2026

- Le projet est réparti en trois dépôts : `pipeline` part dans [fdw-kit](https://github.com/benjamin-fukdawurld/fdw-kit), le tour par tour dans [fdw-tgk](https://github.com/benjamin-fukdawurld/fdw-tgk). `kit/` et `concat.ts` restent ici, hors de l'espace de travail, jusqu'à la validation de leur suppression.
- Nx est retenu comme outil de monorepo, un point ouvert d'`objective.md`.
- L'espace de travail est renommé `@fdw-dnd5/source` ; la couverture, le CI (sans Nx Cloud) et la documentation Starlight sont en place.
- `@fdw-dnd5/core` est un squelette vide ; ses tests vérifient les liens avec `fdw-kit` et `fdw-tgk`.
- Warhammer et les autres jeux ne sont pas dans la roadmap.
- `apps/docs` déclare `cookie` : sans elle, le build d'Astro prend la vieille version amenée par `verdaccio`.
- Le registre npm local (`npx nx local-registry registry`) a son projet, `tools/registry` : à la racine, il faisait prendre les packages des dépôts voisins pour une application par la règle `@nx/enforce-module-boundaries`.
