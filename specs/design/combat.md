# `@fdw-dnd5/combat`

Statut : implémenté le 29 décembre 2026 (lot 2), passé sur [`effects`](effects.md) (lot 4) et complété par les actions et les attaques du lot 5, étape 1, le même jour.

L'état d'un combat et ce qui le change : les points de vie, les conditions, l'attaque, l'initiative et les actions d'un tour. Le package réunit [`core`](core.md), [`character`](character.md), [`equipment`](equipment.md) et [`@fdw-tgk/turn`](https://github.com/benjamin-fukdawurld/fdw-tgk).

**Hors périmètre** :

- la carte et les positions (le jeu donne les distances), les camps, la fin du combat ;
- les sorts et la concentration ;
- la taille des créatures (lot 5, étape 2) : le jeu vérifie celle d'une cible empoignée, bousculée ou poussée ;
- où se cacher, qui est assez près pour aider ou pour une attaque d'opportunité : le jeu connaît les positions ;
- le retour d'un mort : `leave`, de `turn`, est définitif.

## L'API

```ts
interface CombatState extends TurnState<CombatEvents> {
  combatants: Record<string, Combatant>;
  pending: { attack; test; damage; healing }; // ce qui se résout, sinon null
}

class Combat<C extends CombatState> {
  turn: Turn<CombatEvents, C, CombatRefusal>;
  pipelines: { test; damage; healing; attack };
  constructor(roller: Roller, { decide }?);
  register(definition: EffectDefinition): this; // onTest, onDamageTaken…
  unregister(id): void;
  removeBySource(source): number;
  begin(combatants, situations?): Promise<{ state; initiative }>;

  // Depuis un middleware posé sur l'état :
  attack(ctx, request): Promise<RunResult<Attack, CombatRefusal>>;
  test(ctx, test);
  damage(ctx, request);
  heal(ctx, request);
  spend(ctx, id, cost);
  dash(ctx, id, cost?);
  dodge(ctx, id, cost?);
  move(ctx, id, feet, { difficult, dragging }?);
  standUp(ctx, id);
  change(ctx, id, fn: (combatant) => Combatant): void;
  apply(ctx, id, effect): void;
  endOn(ctx, id, event): void;
  use(ctx, id, resource, amount?);
  recover(ctx, id, event): void;
  react(ctx, id, source): Promise<boolean>;

  // Les actions, qui rendent leur test quand elles en ont un :
  disengage(ctx, id, cost?);
  hide(ctx, id, { cost, situation }?);
  search(ctx, id, { skill, target });
  study(ctx, id, { skill });
  influence(ctx, id, { skill, target });
  help(ctx, id, { target, allies } | { ally, skill }, cost?);
  firstAid(ctx, id, target, { cost, situation }?);
  interact(ctx, id);
  utilize(ctx, id, cost?);
  ready(ctx, id, { trigger, response });
  trigger(ctx, id): Promise<boolean>;

  // Les attaques à mains nues et l'opportunité :
  grapple(ctx, { attacker, target, distance, cost, save });
  shove(ctx, { …, effect: 'prone' | 'push' });
  escape(ctx, id, { grappler, skill, cost }?);
  release(ctx, id, target): void;
  leaveReach(ctx, id, threats): Promise<Attack[]>;
}

// Sur un combattant, sans état ni dés :
(createCombatant, wield, freeHands, currentSpeed, movementLeft);
(applyEffect, endEffect, addCondition, removeCondition, exhaust);
(currentArmorClass, afterFight);

// Dans le pipeline d'un jet :
(reactInRoll, spendInRoll, leftInRoll);

(takeDamage, regainHitPoints, grantTemporary);
(failDeathSave, passDeathSave, stabilize, isDying);

// Les tests et les dégâts, avant le pipeline :
(combatTest, attackTest, initiativeTest, deathSaveTest);
(createDamage, resolveDamage, createHealing);
```

## Les décisions

- **Les règles de 2024** là où elles diffèrent de 2014 : l'épuisement (−2 par niveau aux tests, −5 pieds), la surprise (un désavantage à l'initiative), l'initiative d'une créature neutralisée. `equipment` avait déjà fait ce choix pour le bouclier.
- **Deux étages.** Des fonctions pures changent un combattant ; `Combat` les applique à l'état, avec les dés, les coûts et les événements. Les premières se testent sans pipeline.
- **`change` est le seul passage** pour ce qui peut faire tomber ou mourir. Un mort quitte donc toujours les tours, quelle qu'en soit la cause.
- **Une action refusée se défait seule.** Chaque méthode est un pipeline imbriqué : le refus rend le coût, la munition et le déplacement, et le tour continue. Le jeu peut proposer autre chose.
- **`pending`** existe parce qu'un pipeline imbriqué travaille sur une partie de l'état, pas sur une copie. Une action rend l'ancienne valeur en finissant : une riposte peut avoir lieu au milieu d'une attaque.
- **Le test porte l'état des deux créatures** (`roller`, `target`). Un seul middleware, `conditionsEffect`, traduit toutes les conditions. Un middleware par condition posée vivrait hors de l'état : un tour refusé ne le retirerait pas. Les autres effets suivent le même principe : un middleware par définition, jamais par porteur.
- **Le coup critique d'office** contre une créature paralysée ou inconsciente passe par `criticalFrom: 1` : il faut encore toucher.
- **Le pipeline des dégâts ne touche pas aux points de vie.** Il s'arrête au total, comme celui de `core` s'arrête au résultat.
- **Les défenses s'appliquent au total d'un type**, pas à chaque dé : deux sources de feu ne sont arrondies qu'une fois.
- **Des dés déjà lancés** (`rolls`) sont acceptés : une boule de feu se lance une fois pour toutes ses cibles.
- **Mourir ou tomber à 0** dépend de la créature (`deathSaves`), pas de son genre : un monstre important peut en avoir.
- **Le jet contre la mort** ne dépend d'aucune caractéristique, mais `D20Test` en demande une : la constitution, sans son modificateur.
- **Une condition finit à un tour et à un round précis** (`until`). Si la créature attendue n'est plus là, elle finit au round suivant.
- **Une réaction revient au début de son propre tour**, donc chaque combattant a son budget. Une action ou un déplacement hors de son tour est refusé.
- **La portée décide du lancer** : une arme `thrown` est lancée dès que la cible est hors d'allonge. Elle quitte la main ; la ramasser ou en prendre une autre revient au jeu.
- **`natural`**, ajoutée aux propriétés d'`equipment`, n'est pas dans les règles : elle évite qu'une morsure demande une main.
- **Un moment par situation du porteur** (`onTest`, `onTargeted`, `onDamageTaken`…), plutôt qu'un pipeline à choisir : une définition ne cherche pas elle-même si le porteur est concerné.
- **Ce qu'un jet dépense est noté dessus** (`spent`), puis payé par le combat dans la même transaction. Le pipeline d'un jet travaille sur le jet seul et n'atteint pas les combattants. Les jets d'initiative, lancés avant que l'état existe, paient de la même façon.
- **L'inspiration héroïque** se propose juste après le jet, avant qu'il soit tranché, pour les d20 et pour les dégâts. Pas pour les soins, dont le combat ne sait pas qui les lance, ni pour des dés lancés d'avance pour plusieurs cibles.
- **Les sauvegardes répétées** se lancent avant que les effets finissent, à la même phase : un effet qui finit à ce tour laisse encore sa sauvegarde.
- **Retirer une condition** à un effet qui en donne d'autres laisse l'effet continuer sans elle.
- **Une attaque supplémentaire se demande** (`extra`), au lieu d'être donnée avec la première : le joueur voit le premier résultat avant de choisir la suite. Le budget du tour garde ce qui la permet.
- **La botte `nick` est celle de la seconde arme**, qui fait l'attaque supplémentaire. Le SRD ne tranche pas quand seule la première l'a.
- **Une botte agit sans être demandée**, sauf `mastery: false` : aucune ne nuit à qui l'utilise. `cleave` et `nick` passent par `extra`.
- **Un effet « à la prochaine attaque »** (aide, `sap`, `vex`) est un effet ordinaire, que le jet concerné consomme. Une seule table (`masteries.ts`) dit quel jet, pour l'appliquer et pour le retirer.
- **`fixed`** marque des dégâts que rien n'augmente (`graze`) : `onDamageDealt` ne s'y applique pas.
- **Pousser est un événement** (`combat.pushed`) : `combat` ne connaît pas les positions.
- **`leaveReach` est à part de `move`** : un déplacement refusé déferait les attaques d'opportunité qu'il a provoquées. Le jeu l'appelle avant, et `move` refuse ensuite de lui-même si la créature est tombée.
- **La main qui empoigne est comptée d'après l'effet** posé sur la cible, sans autre champ à tenir à jour. L'empoignade d'un monstre, sans `hand`, n'en occupe pas.
- **L'empoignade finit dans `change`** quand son auteur est neutralisé : c'est le seul passage pour ce qui peut l'être.
- **La cible d'une empoignade prend sa meilleure sauvegarde**, sauf choix contraire (`save`).
- **Être caché, c'est être invisible**, comme dans les règles de 2024, avec le total du test comme difficulté pour être trouvé.
- **Assommer se décide avant le jet**, et non au moment de tomber à 0 : le résultat est le même, sans question de plus.
- **Un déplacement préparé** donne un effet jusqu'à la fin du tour en cours, qui permet `move` hors de son tour.
- **Un seul tour à la fois** : `turn.run` valide le tour entier. Le jeu attend le joueur dans son middleware.
