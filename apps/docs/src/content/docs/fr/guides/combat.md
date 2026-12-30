---
title: Le combat
description: Les points de vie, les conditions, les attaques et les tours, avec @fdw-dnd5/combat.
sidebar:
  order: 7
---

`@fdw-dnd5/combat` fait combattre des [créatures](/fdw-dnd5/fr/guides/character/) avec leur [équipement](/fdw-dnd5/fr/guides/equipment/). L'état du combat est un objet simple ; la classe `Combat` le change, dans les tours de `@fdw-tgk/turn`. Là où les règles diffèrent, ce sont celles de 2024.

Les positions, les camps et la fin du combat reviennent à votre jeu.

## Commencer un combat

```ts
const doran = createCombatant({
  creature: sheet,
  gear,
  hitPoints: maxHitPoints(sheet),
  deathSaves: true, // sans quoi une créature meurt à 0 point de vie
  wielded: ['longsword'],
  ammunition: { shortbow: 20 },
});

const combat = new Combat(randomRoller());
const { state, initiative } = await combat.begin([doran, goblin], {
  goblin: { disadvantage: ['surprised'] },
});
```

`state.turn` contient l'ordre des tours, `state.combatants` les créatures par identifiant. Votre jeu peut ajouter ses champs à l'état.

## Jouer les tours

Le jeu pose ce que fait une créature dans `combat.turn.actions`, puis lance les tours un par un :

```ts
combat.turn.actions.use({
  source: 'game',
  order,
  middleware: async (ctx) => {
    const result = await combat.attack(ctx, {
      attacker: 'doran',
      target: 'goblin',
      weapon: 'longsword',
      distance: 5,
    });
    if (result.status === 'failure') show(result.reason.code);
    await ctx.next();
  },
});

const result = await combat.turn.run(state);
```

Le début du tour rend les actions, la réaction et le déplacement, puis lance le jet de sauvegarde contre la mort d'une créature mourante. Les conditions se terminent au début ou à la fin d'un tour.

`result.value.events` contient ce qui s'est passé : `combat.damaged`, `combat.healed`, `combat.downed`, `combat.died` et `turn.ended`. Videz la liste avant le tour suivant.

## Les actions

Toutes prennent le contexte d'un middleware posé sur l'état.

| Méthode                                      | Effet                                                    |
| -------------------------------------------- | -------------------------------------------------------- |
| `attack(ctx, request)`                       | Vérifie, lance, puis applique les dégâts                 |
| `move(ctx, id, feet, { difficult })`         | Utilise du déplacement ; le double à terre               |
| `standUp(ctx, id)`                           | Se relever, pour la moitié de la vitesse                 |
| `dash(ctx, id)`, `dodge(ctx, id)`            | Les actions Foncer et Esquiver                           |
| `spend(ctx, id, cost)`                       | Utilise une action pour ce que votre jeu fait lui-même   |
| `test(ctx, test)`                            | Une sauvegarde ou un test, préparé avec `combatTest`     |
| `damage(ctx, request)`, `heal(ctx, request)` | Lance, puis applique                                     |
| `change(ctx, id, fn)`                        | Applique à un combattant une des fonctions vues plus bas |
| `apply(ctx, id, effect)`                     | Pose un effet sur un combattant                          |
| `endOn(ctx, id, event)`                      | Met fin aux effets qu'un événement termine               |
| `use(ctx, id, resource, amount)`             | Dépense une ressource                                    |
| `recover(ctx, id, event)`                    | Rend les ressources qu'un événement rend                 |
| `react(ctx, id, source)`                     | Propose une réaction ; dit si elle a servi               |

Une action refusée ne change rien et ne coûte rien, et le tour continue. La raison a un `code` :

| Code                                                    | Raison                                               |
| ------------------------------------------------------- | ---------------------------------------------------- |
| `combat.not-its-turn`                                   | Seule une réaction s'utilise dans le tour d'un autre |
| `combat.spent`, `combat.no-movement`                    | Il ne reste rien pour ce tour                        |
| `combat.incapacitated`, `combat.dead`, `combat.charmed` | L'état de la créature, ou de sa cible                |
| `combat.out-of-range`                                   | Au-delà de l'allonge ou de la portée longue          |
| `combat.not-wielded`, `combat.no-free-hand`             | L'arme n'est pas en main, ou demande aussi l'autre   |
| `combat.no-ammunition`                                  | Plus rien à tirer                                    |
| `combat.no-resource`                                    | Pas assez d'une ressource                            |
| `combat.prevented`                                      | Pour les effets de votre jeu                         |

## Attaquer

`distance` est en pieds. Au-delà de la portée normale, ou avec une arme à distance à côté d'un ennemi en état d'agir, l'attaque a un désavantage. Une arme qui a la propriété `thrown` est lancée quand la cible est hors d'allonge, et quitte la main.

- `cost` : `'action'` par défaut, `'bonusAction'`, `'reaction'`, ou `null` pour une attaque gratuite. Une action paie `attacksPerAction` attaques.
- `twoHands` : à deux mains, pour une arme polyvalente.
- `situation` : l'avantage, les bonus… Sa `difficulty` remplace la classe d'armure, pour une cible à couvert : ajoutez l'abri à `currentArmorClass(target)`.

`wield(combatant, ids)` prend des armes en main. Un bouclier occupe une main ; une arme qui a la propriété `natural`, comme une morsure, n'en occupe aucune.

## Les dégâts

```ts
const { rolls } = rollDice('8d6', roller);
for (const target of targets) {
  await combat.damage(ctx, {
    target,
    parts: [{ dice: '8d6', type: 'fire', rolls }], // lancés une fois pour tous
    halved: saved.has(target) ? ['save'] : [],
  });
}
```

Sans `rolls`, le pipeline lance les dés. Pour chaque type, les dégâts sont divisés par deux par `halved`, puis par la résistance, puis doublés par la vulnérabilité. Elles se donnent à `createCombatant`, dans `defenses`.

À 0 point de vie, une créature qui a des jets de sauvegarde contre la mort tombe inconsciente et à terre. Si le reste des dégâts atteint son maximum, elle meurt.

## Les conditions

```ts
combat.change(ctx, 'goblin', (goblin) =>
  addCondition(goblin, {
    condition: 'poisoned',
    source: 'doran',
    until: { id: 'doran', round: state.turn.round + 1, phase: 'end' },
  }),
);
```

Les conditions agissent d'elles-mêmes sur les tests, la vitesse et les actions. Trois points reviennent à votre jeu :

- une créature aveuglée ou assourdie rate les tests qui demandent le sens perdu ;
- une créature effrayée est supposée voir ce qui l'effraie ;
- une empoignade ne cesse pas quand les deux créatures s'éloignent.

Une condition est un effet qui porte son nom : elle dure jusqu'à ce qu'on la retire, ou finit comme tout autre [effet](/fdw-dnd5/fr/guides/effects/). `change` accepte aussi `removeCondition`, `applyEffect`, `endEffect`, `exhaust`, `grantTemporary`, `stabilize` et `wield`.

## Les effets

Ce qu'un [effet](/fdw-dnd5/fr/guides/effects/) fait à son porteur s'écrit une fois, moment par moment, puis s'enregistre. Quiconque porte un effet de ce nom, dans l'état, est concerné.

```ts
// Esquive instinctive
const uncannyDodge: EffectDefinition = {
  id: 'uncanny-dodge',
  onDamageTaken: {
    apply: async (ctx, effect, combat) => {
      const { target } = ctx.value.bearers;
      if (await reactInRoll(ctx, target, effect.id, combat.decide)) {
        ctx.update((draft) => {
          draft.halved.push(effect.id);
        });
      }
    },
  },
};
combat.register(uncannyDodge);
```

| Moment                     | Quand                                                    | Porte sur  |
| -------------------------- | -------------------------------------------------------- | ---------- |
| `onTest`                   | Le porteur fait un test de d20, avant le jet             | Le test    |
| `onTargeted`               | Une attaque est lancée contre le porteur                 | Le test    |
| `onDamageDealt`            | Le porteur inflige des dégâts, avant le jet              | Les dégâts |
| `onDamageTaken`            | Le porteur subit des dégâts, avant leur calcul           | Les dégâts |
| `onHealed`                 | Le porteur est soigné, avant le jet                      | Les soins  |
| `onAttack`                 | Le porteur attaque, avant le jet                         | L'état     |
| `onAttacked`               | Le porteur est attaqué : le jet est fait, pas les dégâts | L'état     |
| `onTurnStart`, `onTurnEnd` | Le tour du porteur                                       | L'état     |

`order` place un moment ailleurs dans son pipeline.

Sur l'état, `combat.react(ctx, id, name)` propose une réaction. Le pipeline d'un jet n'atteint pas les combattants : `reactInRoll` et `spendInRoll` y notent ce qui est dépensé, dans `spent`, et le combat le paie avec le jet.

### Sur les pipelines

Ce qui n'appartient à aucune créature se pose directement sur un pipeline, entre deux étapes :

| Pipeline                   | Étapes                                    | Porte sur                                        |
| -------------------------- | ----------------------------------------- | ------------------------------------------------ |
| `combat.pipelines.test`    | `d20Order` : `roll`, `resolve`            | Tous les tests de d20, avec `roller` et `target` |
| `combat.pipelines.damage`  | `damageOrder` : `roll`, `resolve`         | Les dégâts                                       |
| `combat.pipelines.healing` | `healingOrder` : `roll`, `resolve`        | Les soins                                        |
| `combat.pipelines.attack`  | `attackOrder` : `check`, `roll`, `damage` | Tout l'état, avec `pending.attack`               |

```ts
combat.pipelines.test.use({
  source: 'heat',
  order: before(d20Order.roll),
  middleware: async (ctx) => {
    ctx.update((draft) => {
      draft.disadvantage.push('heat');
    });
    await ctx.next();
  },
});
```

`combat.removeBySource(source)` le retire partout. Ce que coûte une armure en fait partie : `combat.pipelines.test.use(gearEffect('doran', gear))`.

## Après le combat

`afterFight(state)` rend les combattants, pour la suite de l'aventure : ce qui reste de leurs effets est de nouveau en secondes, et le budget d'un tour est oublié.
