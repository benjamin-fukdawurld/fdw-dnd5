# `@fdw-dnd5/combat`

Statut : implémenté le 29 décembre 2026 (lot 2), passé sur [`effects`](effects.md) le même jour (lot 4).

L'état d'un combat et ce qui le change : les points de vie, les conditions, l'attaque, l'initiative et les actions d'un tour. Le package réunit [`core`](core.md), [`character`](character.md), [`equipment`](equipment.md) et [`@fdw-tgk/turn`](https://github.com/benjamin-fukdawurld/fdw-tgk).

**Hors périmètre** :

- la carte et les positions (le jeu donne les distances), les camps, la fin du combat ;
- les sorts et la concentration ;
- l'attaque d'opportunité, l'aide, le désengagement, se cacher, se tenir prêt : le jeu les fait avec `spend`, `attack` et des effets ;
- les propriétés `heavy`, `light` et `loading`, l'attaque à deux armes, l'attaque sans arme et le coup non mortel ;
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
  move(ctx, id, feet, { difficult }?);
  standUp(ctx, id);
  change(ctx, id, fn: (combatant) => Combatant): void;
  apply(ctx, id, effect): void;
  endOn(ctx, id, event): void;
  use(ctx, id, resource, amount?);
  recover(ctx, id, event): void;
  react(ctx, id, source): Promise<boolean>;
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
- **Un seul tour à la fois** : `turn.run` valide le tour entier. Le jeu attend le joueur dans son middleware.
