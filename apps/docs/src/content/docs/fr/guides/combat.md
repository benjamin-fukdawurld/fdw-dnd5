---
title: Le combat
description: Les points de vie, les conditions, les attaques et les tours, avec @fdw-dnd5/combat.
sidebar:
  order: 7
---

`@fdw-dnd5/combat` fait combattre des [créatures](/fdw-dnd5/fr/guides/character/) avec leur [équipement](/fdw-dnd5/fr/guides/equipment/). L'état du combat est un objet simple ; la classe `Combat` le change, dans les tours de `@fdw-tgk/turn`. Là où les règles diffèrent, ce sont celles de 2024.

La fin du combat revient à votre jeu. Les positions et les camps aussi, sauf si vous placez le combat sur une [carte](/fdw-dnd5/fr/guides/space/), qui calcule alors les distances, les abris, la vue et les attaques d'opportunité.

## Commencer un combat

```ts
const doran = createCombatant({
  creature: sheet,
  gear,
  hitPoints: maxHitPoints(sheet),
  deathSaves: true, // sans quoi une créature meurt à 0 point de vie
  wielded: ['longsword'],
  ammunition: { arrow: 20 },
});

const combat = new Combat(randomRoller());
const { state, initiative } = await combat.begin([doran, goblin], {
  goblin: { disadvantage: ['surprised'] },
});
```

Pour un personnage fait avec [`resolveBuild`](/fdw-dnd5/fr/guides/creation/), `combatantOf(sheet, { gear })` remplit le reste. Son espèce et ses dons agissent aussi avec [`TRAITS`](/fdw-dnd5/fr/guides/traits/).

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

`result.value.events` contient ce qui s'est passé : `combat.damaged`, `combat.healed`, `combat.downed`, `combat.knocked-out`, `combat.died`, `combat.revived`, `combat.pushed`, `combat.unseated` et `turn.ended`. Videz la liste avant le tour suivant.

## Les actions

Toutes prennent le contexte d'un middleware posé sur l'état.

| Méthode                                                                     | Effet                                                                                                                 |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `attack(ctx, request)`                                                      | Vérifie, lance, puis applique les dégâts                                                                              |
| `move(ctx, id, feet, { movement, difficult, dragging })`                    | Utilise du déplacement : voir [plus bas](#se-déplacer)                                                                |
| `standUp(ctx, id)`                                                          | Se relever, pour la moitié de la vitesse                                                                              |
| `kill(ctx, id)`                                                             | Tue aussitôt, quels que soient les points de vie, sauf si un effet le permet (`outlives`) : il finit alors à la place |
| `playAgain(ctx)`                                                            | Qui joue prend un autre tour juste après celui-ci                                                                     |
| `jump(ctx, id, { kind, feet, running })`, `fall(ctx, id, feet)`             | Voir [plus bas](#sauter-et-tomber)                                                                                    |
| `mount(ctx, id, mount)`, `dismount(ctx, id)`                                | Voir [plus bas](#chevaucher)                                                                                          |
| `knockProne(ctx, id, source)`, `push(ctx, id, by, feet)`, `unseat(ctx, id)` | Ce qu'une créature subit malgré elle, et son cavalier avec elle                                                       |
| `dash(ctx, id)`, `dodge(ctx, id)`                                           | Les actions Foncer et Esquiver                                                                                        |
| `disengage(ctx, id)`                                                        | Se désengager : aucune attaque d'opportunité pour ce tour                                                             |
| `hide(ctx, id)`, `search(ctx, id, { skill, target })`                       | Se cacher, ou trouver qui est caché                                                                                   |
| `magic(ctx, id)`                                                            | L'action Magie ; [`@fdw-dnd5/magic`](/fdw-dnd5/fr/guides/magic/) la prend pour lancer un sort                         |
| `study(ctx, id, { skill })`, `influence(ctx, id, { skill, target })`        | Étudier, influencer : le test de l'action ; la suite revient à votre jeu                                              |
| `help(ctx, id, aid)`, `firstAid(ctx, id, target)`                           | Aider : donne l'avantage ; stabilise, ou réveille qui est assommé                                                     |
| `ready(ctx, id, { trigger, response })`, `trigger(ctx, id)`                 | Se tenir prêt, puis agir                                                                                              |
| `strike(ctx, test)`                                                         | Un jet d'attaque à vous, auquel la cible peut réagir                                                                  |
| `interact(ctx, id)`, `utilize(ctx, id)`                                     | Manipule un objet : une fois gratuitement, puis avec l'action                                                         |
| `changeShield(ctx, id, shield)`                                             | Met un bouclier, ou pose le sien avec `null`                                                                          |
| `grapple`, `shove`, `escape`, `release`                                     | Voir [plus bas](#empoigner-et-bousculer)                                                                              |
| `leaveReach(ctx, id, threats)`                                              | Propose les attaques d'opportunité                                                                                    |
| `spend(ctx, id, cost)`                                                      | Utilise une action pour ce que votre jeu fait lui-même                                                                |
| `spendAttack(ctx, id)`                                                      | Utilise une des attaques de l'action Attaquer                                                                         |
| `test(ctx, test)`                                                           | Une sauvegarde ou un test, préparé avec `combatTest`                                                                  |
| `save(ctx, id, { ability, difficulty })`                                    | Une sauvegarde                                                                                                        |
| `damage(ctx, request)`, `heal(ctx, request)`                                | Lance, puis applique                                                                                                  |
| `blast(ctx, { attacker, targets, save, parts })`                            | Lance les dégâts une fois, avec une sauvegarde pour chaque cible                                                      |
| `resize(ctx, id, effect)`                                                   | Pose un effet qui change la taille, si la carte a la place                                                            |
| `change(ctx, id, fn)`                                                       | Applique à un combattant une des fonctions vues plus bas                                                              |
| `apply(ctx, id, effect)`                                                    | Pose un effet sur un combattant                                                                                       |
| `endOn(ctx, id, event)`                                                     | Met fin aux effets qu'un événement termine                                                                            |
| `happen(ctx, id, event)`                                                    | Annonce un événement, comme un repos : les effets agissent ou finissent, les ressources reviennent                    |
| `use(ctx, id, resource, amount)`                                            | Dépense une ressource                                                                                                 |
| `recover(ctx, id, event)`                                                   | Rend les ressources qu'un événement rend                                                                              |
| `react(ctx, id, source, target)`                                            | Propose une réaction ; dit si elle a servi                                                                            |

La plupart acceptent un `cost`, pour une capacité qui en fait une action bonus, et celles qui lancent un dé une `situation`.

Une action refusée ne change rien et ne coûte rien, et le tour continue. La raison a un `code` :

| Code                                                      | Raison                                                                                     |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `combat.not-its-turn`                                     | Seule une réaction s'utilise dans le tour d'un autre                                       |
| `combat.spent`, `combat.no-movement`                      | Il ne reste rien pour ce tour                                                              |
| `combat.incapacitated`, `combat.dead`, `combat.charmed`   | L'état de la créature, ou de sa cible                                                      |
| `combat.out-of-range`                                     | Au-delà de l'allonge ou de la portée longue                                                |
| `combat.not-wielded`, `combat.no-free-hand`               | L'arme n'est pas en main, ou demande aussi l'autre                                         |
| `combat.no-ammunition`                                    | Plus rien à tirer                                                                          |
| `combat.shield`                                           | Déjà un bouclier, ou aucun à poser                                                         |
| `combat.loading`                                          | L'arme a déjà tiré avec cette action                                                       |
| `combat.no-extra`                                         | Rien ne permet cette attaque supplémentaire, ou plus                                       |
| `combat.no-follow-up`                                     | Ne se fait qu'après l'action Attaquer, ou l'action Magie, au même tour                     |
| `combat.not-melee`                                        | Seule une attaque de corps à corps assomme                                                 |
| `combat.not-grappled`                                     | Aucune empoignade dont s'échapper, ou pour traîner                                         |
| `combat.untrained`                                        | Aider avec une compétence demande de la maîtriser                                          |
| `combat.no-resource`                                      | Pas assez d'une ressource                                                                  |
| `combat.no-speed`, `combat.prone`                         | Elle ne se déplace pas ainsi, ou pas à terre                                               |
| `combat.too-far`                                          | Plus loin qu'elle ne saute                                                                 |
| `combat.too-large`                                        | Plus d'une taille au-dessus                                                                |
| `combat.covered`                                          | La cible a un abri total                                                                   |
| `combat.mounted`, `combat.not-mounted`, `combat.no-mount` | Elle chevauche, elle ne chevauche pas, ou ne peut pas monter cette créature                |
| `combat.controlled`                                       | Une monture contrôlée ne fait que foncer, se désengager et esquiver                        |
| `combat.blocked`, `combat.occupied`, `combat.in-sight`    | Sur une [carte](/fdw-dnd5/fr/guides/space/) : un mur, une créature, un ennemi qui voit     |
| `combat.no-room`, `combat.lit`                            | La place manque pour grandir ; la créature est en pleine lumière                           |
| `combat.not-held`, `combat.unseen`                        | On n'attache que qui est empoigné, neutralisé ou entravé ; le lanceur doit voir sa cible   |
| `combat.no-effect`                                        | Cela ne ferait rien à cette créature                                                       |
| `combat.no-rest`                                          | En combat, à 0 point de vie, ou trop tôt après un [repos long](/fdw-dnd5/fr/guides/rests/) |
| `combat.not-prepared`, `combat.no-slot`…                  | Ceux d'une [incantation](/fdw-dnd5/fr/guides/magic/#les-refus)                             |
| `combat.prevented`                                        | Pour les effets de votre jeu                                                               |

## Attaquer

`distance` est en pieds. Au-delà de la portée normale, ou avec une arme à distance à côté d'un ennemi en état d'agir, l'attaque a un désavantage. Une arme qui a la propriété `thrown` est lancée quand la cible est hors d'allonge, et quitte la main.

- `cost` : `'action'` par défaut, `'bonusAction'`, `'reaction'`, ou `null` pour une attaque gratuite. Une action paie `attacksPerAction` attaques.
- `twoHands` : à deux mains, pour une arme polyvalente.
- `extra` : une attaque qu'une autre permet, à la place de `cost` (voir plus bas).
- `mastery` : `false` pour se passer de la botte de l'arme.
- `knockOut` : une attaque de corps à corps qui mettrait la cible à 0 la laisse inconsciente à 1 point de vie, jusqu'à un repos court, un soin ou `firstAid`.
- `situation` : l'avantage, les bonus… Sa `difficulty` remplace la classe d'armure.
- `cover` : l'abri de la cible. `'half'` ajoute 2 à la classe d'armure, `'three-quarters'` ajoute 5, et `'total'` refuse l'attaque. Pour une sauvegarde de dextérité, donnez `coverBonus('half')` à ses `bonuses`.
- `unseen` : `'target'`, `'attacker'` ou les deux, quand la lumière ou un obstacle empêche l'autre de les voir. Les conditions comptent d'elles-mêmes.

`wield(combatant, ids)` prend des armes en main. Un bouclier occupe une main ; une arme qui a la propriété `natural`, comme une morsure, n'en occupe aucune. Tout le monde peut attaquer avec `unarmed-strike`, l'attaque à mains nues, sans équipement.

### Les attaques supplémentaires

- `extra: 'light'` : après une attaque avec une arme légère, une de plus avec une autre arme légère, pour l'action bonus. La botte `nick` de cette seconde arme la rend gratuite.
- `extra: 'cleave'` : après avoir touché avec une arme qui a la botte `cleave`, une de plus sur une seconde créature. Votre jeu vérifie qu'elle est à côté de la première.

Elles n'ajoutent pas la caractéristique aux dégâts, sauf si elle est négative. Chacune se fait une fois par tour.

### Les bottes d'arme

La botte (`mastery`) d'une arme agit d'elle-même, pour une créature qui a son identifiant dans `gear.training.masteries` :

| Botte            | Ce qui se passe                                                                           |
| ---------------- | ----------------------------------------------------------------------------------------- |
| `cleave`, `nick` | Voir plus haut                                                                            |
| `graze`          | Une attaque ratée inflige le modificateur de caractéristique, que rien n'augmente         |
| `push`           | Un événement `combat.pushed` : votre jeu déplace la cible ; rien au-dessus de la taille G |
| `sap`            | Un désavantage à la prochaine attaque de la cible                                         |
| `slow`           | 10 pieds de moins, jusqu'à votre prochain tour                                            |
| `topple`         | Une sauvegarde de constitution, ou à terre                                                |
| `vex`            | L'avantage à votre prochaine attaque contre la cible                                      |

### Les attaques d'opportunité

Votre jeu connaît les positions : il appelle `leaveReach` juste avant le déplacement, avec ceux qui sont assez près et leur arme.

```ts
await combat.leaveReach(ctx, 'goblin', [
  { attacker: 'doran', weapon: 'longsword' },
]);
await combat.move(ctx, 'goblin', 30); // refusé s'il est tombé
```

`decide` est interrogée pour chacun de ceux qui ont une réaction et voient la créature. Rien n'est proposé après `disengage`. Ne l'appelez pas pour une créature poussée ou téléportée.

### Empoigner et bousculer

```ts
const doran = { attacker: 'doran', target: 'goblin', distance: 5 };
const { value: save } = await combat.grapple(ctx, doran);
await combat.shove(ctx, { ...doran, effect: 'prone' }); // ou 'push'
```

Chacune remplace une attaque, et rend la sauvegarde de la cible. Empoigner demande une main libre, et l'occupe. L'empoignade finit avec `escape`, avec `release`, ou quand son auteur est neutralisé.

Pour l'empoignade d'un monstre, ajoutez la condition avec la difficulté de son bloc de statistiques : `data: { difficulty: 14 }`.

La cible ne doit pas dépasser son adversaire de plus d'une taille. La taille est dans la [fiche](/fdw-dnd5/fr/guides/character/#la-taille-et-les-sens) ; sans elle, une créature est de taille M.

## Se déplacer

```ts
const eagle = createCombatant({ ..., speed: 10, speeds: { fly: 60 } });
await combat.move(ctx, 'eagle', 50, { movement: 'fly' });
```

`movement` vaut `'walk'` par défaut, ou `'climb'` (grimper), `'swim'` (nager), `'fly'` (voler), `'burrow'` (creuser). Les deux derniers demandent une vitesse dans `speeds`. Ce qui est utilisé avec une vitesse compte pour toutes, et un effet qui change la vitesse les change toutes.

Chaque pied en coûte un de plus :

- en terrain difficile (`difficult`), ou autant de pieds en plus par pied avec un nombre : `difficult: 3`, à travers des épines ;
- à terre, où une créature ne peut que ramper ;
- pour grimper ou nager sans la vitesse qui le permet ;
- en traînant (`dragging`) une créature empoignée, sauf si elle est de taille TP ou deux tailles en dessous.

Votre jeu sait qui est en l'air : quand `staysAloft(combatant)` est faux, faites tomber la créature avec `fall`. `hover: true`, dans `speeds`, l'y maintient.

### Sauter et tomber

- **`jump`** prend un `kind`, `'long'` (en longueur) ou `'high'` (en hauteur). `running`, l'élan, compte si la créature s'est déplacée de 10 pieds à ce tour ; sans lui, elle saute deux fois moins loin. `jumpDistance`, de `character`, donne le maximum. Avec `difficult`, un saut en longueur finit par un test, ou à terre.
- **`fall`** inflige 1d6 tous les 10 pieds, 20d6 au plus, et laisse à terre qui est blessé. Avec `liquid: true`, `decide` est interrogée pour une réaction, `dive` : son test divise les dégâts par deux.

### Chevaucher

```ts
await combat.mount(ctx, 'mira', 'horse'); // la moitié de la vitesse de Mira
await combat.move(ctx, 'horse', 60);
```

La monture doit avoir au moins une taille de plus que son cavalier. Votre jeu vérifie qu'elle est à côté, et consentante.

- **Une monture contrôlée** prend l'initiative de son cavalier et agit à son tour : elle se déplace, fonce, se désengage et esquive. Elle garde sa propre place dans les tours, juste avant lui, pour que ses effets finissent ; ce qu'elle y tente est refusé.
- **Une monture indépendante** garde ses tours et ses actions : `{ controlled: false }`.
- **Un cavalier tombe**, à terre, quand lui ou sa monture se retrouve à terre, ou quand la monture est poussée, sauf s'il réussit une sauvegarde. `shove`, les bottes, `fall`, `knockProne` et `push` la demandent. Appelez `unseat` quand votre jeu déplace la monture malgré elle.
- Si l'un des deux meurt ou tombe inconscient, ou si le cavalier est poussé, ils sont séparés aussitôt, avec un événement `combat.unseated`.

### Une charge trop lourde

`overloaded: true`, sur une créature qui déplace plus qu'elle ne peut porter, lui laisse 5 pieds de vitesse au plus. Votre jeu le dit, d'après son [inventaire](/fdw-dnd5/fr/guides/inventory/#le-poids).

### Sous l'eau

Votre jeu dit qui est sous l'eau : `combat.change(ctx, id, (value) => ({ ...value, underwater: true }))`. Alors :

- une arme de corps à corps a un désavantage sans vitesse de nage, sauf si elle est perforante ;
- un tir a un désavantage, et rate au-delà de la portée normale, si l'attaquant ou la cible est sous l'eau ;
- le feu rencontre une résistance.

## Les sens

Les `senses` de la [fiche](/fdw-dnd5/fr/guides/character/#la-taille-et-les-sens) agissent sur les attaques, dans leur portée : `blindsight` (vision aveugle) voit sans les yeux, `truesight` (vision véritable) voit l'invisible. `canSee(statusOf(seer), seen, distance)` répond à votre jeu. La lumière, l'obscurité et la perception des vibrations demandent une [carte](/fdw-dnd5/fr/guides/space/#les-abris-et-la-vue).

## Se cacher, aider, se tenir prêt

- **`hide`** rend invisible en cas de réussite, jusqu'à ce que la créature attaque ou dise les mots d'un sort. Le total devient la difficulté pour la trouver avec `search`. Votre jeu dit quand se cacher est possible, et met fin à l'effet quand un bruit trahit la créature : `endEffect(value, 'hidden')`.
- **`help`** reçoit `{ target, allies }`, pour la prochaine attaque d'un des alliés contre un ennemi, ou `{ ally, skill }`, pour le prochain test d'un allié. L'aide dure jusqu'au prochain tour de qui la donne.
- **`ready`** garde le déclencheur (`trigger`) en texte. Quand il se produit, votre jeu appelle `combat.trigger(ctx, id)`, qui propose la réaction. Si elle rend `true`, faites l'action avec `cost: null`, ou `move` pour une `response` de `'move'`. Pour un sort, prenez [`magic.ready`](/fdw-dnd5/fr/guides/magic/#se-tenir-prêt-à-lancer-un-sort).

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

`revive(combatant, hitPoints)` ramène une créature d'entre les morts, avec 1 point de vie par défaut. Donnée à `change`, elle la remet aussi dans les tours, à la même place, avec un événement `combat.revived`.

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
- une empoignade ne cesse pas quand les deux créatures s'éloignent : appelez `release`. Une [carte](/fdw-dnd5/fr/guides/space/) le fait.

Une condition est un effet qui porte son nom : elle dure jusqu'à ce qu'on la retire, ou finit comme tout autre [effet](/fdw-dnd5/fr/guides/effects/). `change` accepte aussi `removeCondition`, `applyEffect`, `endEffect`, `exhaust`, `grantTemporary`, `stabilize`, `revive` et `wield`.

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

| Moment                     | Quand                                                                                               | Porte sur  |
| -------------------------- | --------------------------------------------------------------------------------------------------- | ---------- |
| `onTest`                   | Le porteur fait un test de d20, avant le jet                                                        | Le test    |
| `onTargeted`               | Une attaque est lancée contre le porteur                                                            | Le test    |
| `onWitnessed`              | Quelqu'un a fait un test de d20, avant qu'il s'applique                                             | Le test    |
| `onDamageDealt`            | Le porteur inflige des dégâts, avant le jet                                                         | Les dégâts |
| `onDamageTaken`            | Le porteur subit des dégâts, avant leur calcul                                                      | Les dégâts |
| `onHurt`                   | Le porteur a perdu des points de vie                                                                | L'état     |
| `onHealed`                 | Le porteur est soigné, avant le jet                                                                 | Les soins  |
| `onAttack`                 | Le porteur attaque, avant le jet                                                                    | L'état     |
| `onAttacked`               | Une attaque est lancée contre le porteur, avec une arme ou un sort ; il peut changer `pending.test` | L'état     |
| `onAimed`                  | Le porteur va être la cible d'une attaque ou d'un sort nuisible ; `pending.aim.lost` l'en protège   | L'état     |
| `onTurnStart`, `onTurnEnd` | Le tour du porteur                                                                                  | L'état     |
| `onSourceTurnStart`        | Le tour de qui l'a posé commence                                                                    | L'état     |
| `onEvent`                  | `combat.happen` annonce un événement au porteur, par nom                                            | L'état     |

`onSourceTurnStart` est une simple fonction, `(ctx, effect, combat, bearer)`.

`order` place un moment ailleurs dans son pipeline.

Sur l'état, `combat.react(ctx, id, name)` propose une réaction. Le pipeline d'un jet n'atteint pas les combattants : `reactInRoll` et `spendInRoll` y notent ce qui est dépensé, dans `spent`, et le combat le paie avec le jet.

### Sur les pipelines

Ce qui n'appartient à aucune créature se pose directement sur un pipeline, entre deux étapes :

| Pipeline                    | Étapes                                               | Porte sur                                              |
| --------------------------- | ---------------------------------------------------- | ------------------------------------------------------ |
| `combat.pipelines.test`     | `d20Order` : `roll`, `resolve`                       | Tous les tests de d20, avec `roller` et `target`       |
| `combat.pipelines.damage`   | `damageOrder` : `roll`, `resolve`                    | Les dégâts                                             |
| `combat.pipelines.hurt`     | `hurtOrder` : `react`                                | Tout l'état, avec `pending.damage`                     |
| `combat.pipelines.healing`  | `healingOrder` : `roll`, `resolve`                   | Les soins                                              |
| `combat.pipelines.attack`   | `attackOrder` : `check`, `roll`, `damage`, `mastery` | Tout l'état, avec `pending.attack`                     |
| `combat.pipelines.attacked` | `attackedOrder` : `react`                            | Tout l'état, avec le jet dans `pending.test`           |
| `combat.pipelines.aim`      | `aimOrder` : `ward`                                  | Tout l'état, avec `pending.aim`                        |
| `combat.pipelines.fall`     | `fallOrder` : `react`                                | Tout l'état, avec `pending.fall`, avant qu'elle blesse |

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

## Vos propres actions

```ts
const run = await combat.action(ctx, 'Prier', async (child) => {
  valueOf(child, await combat.spend(child, 'doran', 'action'));
  if (!heard) child.refuse({ code: 'combat.prevented', detail: { by: 'god' } });
  return 'blessed';
});
```

`action` fait plusieurs choses en une : un refus les défait toutes, et le tour continue. `valueOf` donne la valeur d'une action, ou refuse avec elle. `movementCost` dit ce que coûterait un déplacement.

Un jeu qui a sa propre carte remplit `combat.placement`, pour déplacer ceux qui sont poussés ou désarçonnés. Il peut aussi y donner les distances (`distance`), les ombres (`isShaded`) et la place pour grandir (`resized`).

## Échanger deux initiatives

`swapInitiative(state, 'ana', 'bo')` échange leurs places, avant le premier tour. Une monture contrôlée suit son cavalier.

## Après le combat

`afterFight(state)` rend les combattants, pour la suite de l'aventure : ce qui reste de leurs effets est de nouveau en secondes, et le budget d'un tour est oublié.

Ensuite, `combat.outside(combatants, fn)` lance les mêmes méthodes sans tour ni coût : voir [hors d'un combat](/fdw-dnd5/fr/guides/gear/#hors-dun-combat). Le feu, le manque d'air, la faim et la soif sont dans le [même guide](/fdw-dnd5/fr/guides/gear/#les-dangers), et les [repos](/fdw-dnd5/fr/guides/rests/) dans le leur.
