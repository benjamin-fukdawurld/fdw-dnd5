---
title: Les repos
description: Les repos courts et longs, les dés de vie, le sommeil et les heures qui passent, avec @fdw-dnd5/combat.
sidebar:
  order: 12
---

Un repos se prend [hors d'un combat](/fdw-dnd5/fr/guides/gear/#hors-dun-combat), une créature à la fois.

```ts
import { longRest, shortRest } from '@fdw-dnd5/combat';

const run = await combat.outside(party, async (ctx) => {
  await shortRest(combat, ctx, 'mira');
  await longRest(combat, ctx, 'mira');
});
if (run.status === 'success') party = run.value.combatants;
```

| Fonction                                          | Durée                                   | Ce qu'elle rend                                                                                    |
| ------------------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `shortRest(combat, ctx, id)`                      | 1 heure                                 | Ce qui revient à `short-rest`, et des points de vie pour les dés de vie dépensés                   |
| `longRest(combat, ctx, id, { interruptedAfter })` | 8 heures, ou 4 pour la transe d'un elfe | Tous les points de vie et les dés de vie, ce qui revient aux deux repos, et un niveau d'épuisement |

Les deux donnent `{ hours, finished, dice }` : le temps passé, si le repos est allé au bout, et les dés de vie dépensés. Un repos long met aussi fin aux points de vie temporaires.

Ils font passer leurs propres heures pour la créature : un effet à qui il restait moins de temps est fini. N'appelez pas `elapseEffects` pour ces heures. Pour tout autre moment, `passTime(combat, ctx, id, { amount: 2, unit: 'hour' })` fait de même.

Un repos est refusé avec `combat.no-rest`. Sa raison, `reason`, est `downed` (à 0 point de vie), `fight` (en combat) ou `rested` : un repos long commence au plus tôt 16 heures après le précédent.

## Les dés de vie

Ce sont des ressources, par nombre de faces : `hit-dice:d10`. `combatantOf` donne ceux de toutes les classes. Pour un monstre, ou si certains sont déjà dépensés :

```ts
const wolf = createCombatant({
  creature,
  hitPoints: 11,
  resources: hitDice({ 8: 2 }),
});
hitDiceLeft(wolf.resources); // [{ resource: 'hit-dice:d8', faces: 8, left: 2 }]
```

Pendant un repos court, [`decide`](/fdw-dnd5/fr/guides/effects/#les-décisions) reçoit un `choice` de `hit-dice`, parmi les dés qui restent. La question revient après chaque jet, jusqu'à la réponse `null`, ou jusqu'à ce qu'il n'y ait plus rien à soigner. Chaque dé rend son résultat plus le modificateur de constitution, 1 point de vie au moins. L'inspiration héroïque peut le relancer.

## Un repos interrompu

Un combat, un sort autre qu'un sort mineur ou des dégâts arrêtent un repos. Votre jeu sait quand.

- **Un repos court** ne donne alors rien : appelez seulement `passTime`.
- **Un repos long** donne ce que donne un repos court s'il a duré une heure. Dites quand il s'est arrêté, puis rappelez-le pour le reprendre :

```ts
await longRest(combat, ctx, 'mira', { interruptedAfter: 3 });
// Le combat, puis les 5 heures qui restaient et 1 de plus :
await longRest(combat, ctx, 'mira'); // hours: 6
```

Il se reprend dans l'heure. Plus tard, il recommence de zéro.

## Le sommeil

`fallAsleep` et `stopSleeping` se donnent à `combat.change`. Qui dort est inconscient, jusqu'à des dégâts ou la fin de son repos long. Un elfe reste éveillé.

```ts
combat.change(ctx, 'mira', fallAsleep);
```

Une embuscade commence alors avec `begin`, sur des créatures encore endormies. Un bruit ou un ami les réveille : appelez `stopSleeping`. Elles sont encore à terre.

Qui monte la garde, et combien de temps, revient à votre jeu : un repos long demande 6 heures de sommeil.

## Ce qui change un repos

| `modifiers` d'un effet | Ce qui change                                                                                                                      |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `sleepless`            | Un repos long de 4 heures, éveillé                                                                                                 |
| `restless`             | Tant qu'il est épuisé, la moitié des points de vie des dés de vie, et un repos long qui ne soigne ni les blessures ni l'épuisement |
| `wounds`, `exhaustion` | Ce que le repos ne peut pas rendre tant que l'effet dure                                                                           |

La [peste des égouts](/fdw-dnd5/fr/guides/gear/#les-maladies-magiques) utilise `restless`. Un effet de votre jeu peut aussi agir à la fin d'un repos : [`onEvent`](/fdw-dnd5/fr/guides/combat/#les-effets) avec `short-rest` ou `long-rest`. Un repos long annonce les deux.
