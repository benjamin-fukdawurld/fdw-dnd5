---
title: Matériel, poisons et santé
description: Ce que font le matériel, les poisons, les dangers et les maladies magiques, en combat et en dehors.
sidebar:
  order: 11
---

Les potions, les fioles, les filets, les cordes et les poisons passent par des fonctions qui s'appellent comme les [actions d'un combat](/fdw-dnd5/fr/guides/combat/#les-actions) : un refus ne change rien.

```ts
import { poisonTraits } from '@fdw-dnd5/combat';
import { CONTAGIONS } from '@fdw-dnd5/srd/contagions';
import { GEAR, throwFlask } from '@fdw-dnd5/srd/gear';
import { POISONS } from '@fdw-dnd5/srd/poisons';

const combat = new Combat(roller, {
  traits: { ...TRAITS, ...GEAR, ...CONTAGIONS, ...poisonTraits(POISONS) },
});
```

`traits` contient ce qui agit plus tard de soi-même : l'huile qui prend feu, le venin sur une lame, la fièvre qui revient. Sans lui, ces effets sont là mais ne font rien.

Un combat ne connaît pas l'[inventaire](/fdw-dnd5/fr/guides/inventory/). Une fois l'action réussie, retirez l'objet avec `removeItem`.

## Le matériel

Dans `@fdw-dnd5/srd/gear`. Chaque fonction prend `(combat, ctx, id, …)`.

| Fonction                       | Ce qu'elle fait                                                                                                      |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `drinkPotion(…, { to })`       | Une potion de soins, pour soi ou une créature voisine, en action bonus                                               |
| `drinkAntitoxin(…)`            | Pendant une heure, l'avantage pour éviter ou finir l'état empoisonné, en action bonus                                |
| `useHealersKit(…, target)`     | Stabilise sans test. Ses utilisations sont une ressource : `{ [HEALERS_KIT]: healersKits(1) }`                       |
| `throwFlask(…, target, flask)` | `acid`, `alchemists-fire`, `holy-water` ou `oil`, à la place d'une attaque, jusqu'à 20 pieds                         |
| `throwNet(…, target)`          | Entrave, à la place d'une attaque, jusqu'à 15 pieds                                                                  |
| `bind(…, target, 'rope')`      | Une corde (`rope`), une chaîne (`chain`) ou des menottes (`manacles`), sur qui est empoigné, neutralisé ou entravé   |
| `escapeBond(…, { of, burst })` | Se libère de l'un d'eux, d'un filet ou d'un piège ; `burst` le brise. `of` libère quelqu'un d'un filet ou d'un piège |
| `springTrap(…)`                | Le piège de chasse sur lequel une créature vient de marcher                                                          |
| `crossSpill(…, 'caltrops')`    | `caltrops`, `ball-bearings` ou `burning-oil`, pour qui entre dans la zone. Compte une fois par tour                  |

Ce qui se répand ou se pose au sol prend `combat.utilize`. Votre jeu sait où c'est, et appelle `crossSpill` ou `springTrap` quand quelqu'un arrive.

`distance` vient de la [carte](/fdw-dnd5/fr/guides/space/) quand il y en a une. Sans carte, donnez-la ; à défaut, deux créatures sont voisines. Un lancer prend aussi l'abri de la cible (`cover`), et `unseen` quand le lanceur ne la voit pas.

Une clé, une lame ou un ami patient met fin à un lien sans test : `combat.change(ctx, 'bo', (value) => endEffect(value, 'rope'))`.

L'eau bénite ne blesse que les fiélons et les morts-vivants : dites-le avec le `type` de la créature. Elle est humanoïde par défaut.

### Les lumières

`LIGHTS` dit jusqu'où chacune éclaire, et combien de temps elle brûle. Elles vont dans les [lumières d'une carte](/fdw-dnd5/fr/guides/space/) ; la lanterne sourde demande une `direction` :

```ts
const { bright, dim } = LIGHTS['bullseye-lantern'];
const lantern = { at: 'mira', bright, dim, direction: { x: 1, y: 0 } };
```

`TORCH` est la torche comme arme, à mettre dans les `weapons` de qui en tient une.

## Sur une carte

`@fdw-dnd5/srd/spills` laisse sur la [carte](/fdw-dnd5/fr/guides/space/#les-zones-qui-durent) ce qui couvre le sol, et appelle `crossSpill` tout seul.

```ts
import { SPILLS, lightOil, spill } from '@fdw-dnd5/srd/spills';

for (const area of SPILLS) space.areas.register(area);

// L'action Utiliser ; le point est le milieu du carré.
const run = await spill(space, ctx, 'mira', 'oil', { x: 3.5, y: 2.5 });
if (run.status === 'success') lightOil(space, ctx, run.value);
```

`caltrops` et `oil` couvrent 5 pieds, à 5 pieds au plus ; `ball-bearings` 10 pieds, à 10 pieds au plus. L'huile ne fait rien avant `lightOil`, puis brûle jusqu'à la fin du tour, deux rounds plus tard. Ce qui l'allume revient à votre jeu. `space.areas.end(ctx, key)` ramasse le reste.

## Les poisons

`POISONS` a les 14 poisons du SRD et le poison simple. Les règles sont dans `@fdw-dnd5/combat`, pour que votre jeu ajoute les siens.

| Fonction                                 | Ce qu'elle fait                                                                     |
| ---------------------------------------- | ----------------------------------------------------------------------------------- |
| `expose(combat, ctx, id, poison)`        | La sauvegarde, les dégâts, et ce qui dure. `by` est qui l'a donné                   |
| `coat(combat, ctx, id, weapon, poison)`  | Enduit une arme, ou ses prochaines munitions, d'un poison `injury`, en action bonus |
| `shakeAwake(combat, ctx, id, target)`    | Réveille qui certains poisons ont endormi, avec l'action                            |
| `harvestPoison(combat, ctx, id, poison)` | Le test pour prélever une dose sur une créature venimeuse                           |
| `curePoison(combatant)`                  | Pour `combat.change` : met fin à l'état empoisonné, et à tout ce qui l'accompagne   |

La première blessure délivre ce qui est sur une lame. Une flèche est perdue, qu'elle touche ou non.

```ts
const nightshade: Poison = {
  id: 'nightshade',
  kind: 'ingested',
  difficulty: 14,
  damage: '2d6',
  half: true, // une réussite prend encore la moitié
  poisoned: {
    lasts: { amount: 1, unit: 'hour' },
    conditions: ['blinded'],
  },
};
const traits = poisonTraits({ ...POISONS, nightshade });
```

Donnez tous les poisons à `poisonTraits` en une fois.

## Les dangers

Dans `@fdw-dnd5/combat`, et toujours actifs.

| Fonction                                      | Ce qu'elle fait                                                                                             |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `ignite(combat, ctx, id)`                     | La brûlure : 1d4 dégâts de feu au début de chaque tour                                                      |
| `extinguish(combat, ctx, id)`                 | Se roule au sol, à terre, avec l'action                                                                     |
| `stopBreathing(combat, ctx, id, { choking })` | Retient son souffle, puis gagne un niveau d'épuisement à la fin de chaque tour ; tout de suite si `choking` |
| `breatheAgain(combat, ctx, id)`               | Rend l'air, et retire ces niveaux                                                                           |
| `endDay(combat, ctx, id, { food, water })`    | Compte les livres mangées et les gallons bus dans la journée ; `dailyNeed(creature)` donne le besoin        |

La soif et la faim donnent un épuisement que `exhaust(combatant, -1)` ne retire pas avant un jour avec toute l'eau, ou toute la nourriture.

## Hors d'un combat

`combat.outside` lance les mêmes fonctions entre deux combats. Personne n'a de tour, donc rien ne se paie.

```ts
const run = await combat.outside(party, async (ctx) => {
  await drinkPotion(combat, ctx, 'mira');
  await combat.happen(ctx, 'mira', 'dawn');
});
if (run.status === 'success') party = run.value.combatants;
```

`combat.happen(ctx, id, event)` annonce un événement à une créature. Ses effets agissent, certains finissent, et ses ressources reviennent. Les poisons et les maladies en écoutent trois :

| Événement   | Quand votre jeu l'appelle                          | Qui écoute                                            |
| ----------- | -------------------------------------------------- | ----------------------------------------------------- |
| `dawn`      | Chaque jour                                        | Teinture pâle, fièvre du ricanement, peste des égouts |
| `midnight`  | Chaque nuit                                        | Larmes de minuit                                      |
| `long-rest` | [`longRest`](/fdw-dnd5/fr/guides/rests/) l'annonce | Fièvre du ricanement                                  |

Le temps lui-même passe avec [`passTime`](/fdw-dnd5/fr/guides/rests/), ou tout seul pendant un repos. Un feu ou un manque d'air se compte en tours : jouez-les avec `begin`, même sans ennemi.

## Les maladies magiques

Dans `@fdw-dnd5/srd/contagions` : `cackle-fever` (la fièvre du ricanement), `sewer-plague` (la peste des égouts) et `sight-rot` (la pourriture oculaire).

| Fonction                                            | Ce qu'elle fait                                                                            |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `contract(combat, ctx, id, contagion, { carrier })` | La sauvegarde de qui est exposé ; `null` quand rien ne peut arriver                        |
| `infect(combat, ctx, id, contagion)`                | Sans sauvegarde, comme une potion souillée                                                 |
| `recuperate(combat, ctx, id)`                       | Après 3 jours de repos : une réussite donne l'avantage contre les maladies pendant un jour |
| `applyOintment(combat, ctx, id)`                    | Suspend la pourriture oculaire un jour, et la guérit après le troisième                    |
| `cureContagion(combatant, contagion)`               | Pour `combat.change` : la fin, par magie                                                   |

La peste des égouts gâche aussi les [repos](/fdw-dnd5/fr/guides/rests/#ce-qui-change-un-repos).

## Pas encore là

- Attaquer un objet, comme un filet à couper : voir `escapeBond`, ou mettez fin à l'effet vous-même.
