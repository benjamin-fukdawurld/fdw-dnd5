# `@fdw-dnd5/combat`

Statut : implémenté le 29 décembre 2026 (lot 2), passé sur [`effects`](effects.md) (lot 4) et complété par le lot 5 (les actions et les attaques, puis les créatures et leur milieu), le même jour. Le lot 6 y ajoute de quoi porter une carte, celle de [`space`](space.md), et le lot 7 (le 30 décembre 2026) les traits et les dons, dont le contenu est dans [`srd`](srd.md). Le lot 8, étape 2 y ajoute, le même jour, les poisons, le feu, le manque d'air, la faim et la soif, et l'étape 3 les repos. Le lot 9 y ajoute l'action Magie et la concentration (étape 1), puis le jet d'attaque auquel la cible réagit (étape 3). Le lot 10, étape 1, y ajoute ce que changent les sorts des niveaux 0 à 3, l'étape 2 (le 31 décembre 2026) ceux des niveaux 4 à 6, et l'étape 3 (le 1er janvier 2027) ceux des niveaux 7 à 9.

L'état d'un combat et ce qui le change : les points de vie, les conditions, l'attaque, l'initiative et les actions d'un tour. Le package réunit [`core`](core.md), [`character`](character.md), [`equipment`](equipment.md) et [`@fdw-tgk/turn`](https://github.com/benjamin-fukdawurld/fdw-tgk).

**Hors périmètre** :

- la carte et les positions, qui sont dans [`space`](space.md) ; sans elle, le jeu donne les distances, les abris, qui est en l'air ; les camps, la fin du combat, qui est sous l'eau ;
- les sorts ([`magic`](magic.md)) ;
- la lumière, l'obscurité et la perception des vibrations (`space`) ;
- où se cacher, qui est assez près pour aider ou pour une attaque d'opportunité : le jeu connaît les positions.

## L'API

```ts
interface CombatState extends TurnState<CombatEvents> {
  combatants: Record<string, Combatant>;
  pending: { attack; test; damage; healing }; // ce qui se résout, sinon null
}

class Combat<C extends CombatState> {
  turn: Turn<CombatEvents, C, CombatRefusal>;
  pipelines: { test; damage; healing; attack; attacked; hurt };
  placement: { pushed; unseated; distance?; isShaded?; resized? } | null; // la carte, s'il y en a une
  constructor(roller: Roller, { decide, traits }?);
  register(definition: EffectDefinition): this; // onTest, onDamageTaken…
  unregister(id): void;
  removeBySource(source): number;
  begin(combatants, situations?): Promise<{ state; initiative }>;

  // Depuis un middleware posé sur l'état :
  attack(ctx, request): Promise<RunResult<Attack, CombatRefusal>>;
  test(ctx, test);
  strike(ctx, test): Promise<Result<CombatTest>>; // un jet d'attaque, et la réaction de la cible
  damage(ctx, request);
  heal(ctx, request);
  blast(ctx, { attacker, targets, save, half, parts }): Promise<Result<Blasted[]>>;
  action(ctx, label, fn): Promise<Result<T>>; // plusieurs choses en une
  spend(ctx, id, cost);
  spendAttack(ctx, id, cost?); // une attaque de l'action Attaquer
  resize(ctx, id, effect); // refusé si la carte n'a pas la place
  dash(ctx, id, cost?);
  dodge(ctx, id, cost?);
  move(ctx, id, feet, { movement, difficult, dragging }?);
  standUp(ctx, id);
  jump(ctx, id, { kind, feet, running, difficult });
  fall(ctx, id, feet, { liquid }?): Promise<Result<Damage | null>>;
  mount(ctx, id, mount, { controlled }?);
  dismount(ctx, id);
  // Ce qu'une créature subit, et son cavalier avec elle :
  knockProne(ctx, id, source?): Promise<void>;
  push(ctx, id, by, feet, { pull }?): Promise<void>;
  unseat(ctx, id): Promise<Result<CombatTest>>;
  change(ctx, id, fn: (combatant) => Combatant): void;
  apply(ctx, id, effect): void;
  endOn(ctx, id, event): void;
  kill(ctx, id): boolean; // sans dégâts ; faux si un effet l'a empêché
  playAgain(ctx): void; // un autre tour, juste après
  happen(ctx, id, event): Promise<void>; // onEvent, puis endOn et recover
  save(ctx, id, { ability, difficulty, against, situation });
  outside(combatants, fn): Promise<Result<{ combatants; events; value }>>;
  use(ctx, id, resource, amount?);
  recover(ctx, id, event): void;
  react(ctx, id, source, target?): Promise<boolean>;
  distance(state, a, b): number | null;
  isShaded(state, id): boolean;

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
  magic(ctx, id); // l'action Magie, que `followUp` retient
  ready(ctx, id, { trigger, response });
  trigger(ctx, id): Promise<boolean>;

  // Les attaques à mains nues et l'opportunité :
  grapple(ctx, { attacker, target, distance, cost, save });
  shove(ctx, { …, effect: 'prone' | 'push' });
  escape(ctx, id, { grappler, skill, cost }?);
  release(ctx, id, target): void;
  leaveReach(ctx, id, threats): Promise<Attack[]>;
}

// Ce que donne un trait ou un don, sous le nom qu'il a sur la fiche
interface Trait {
  effect?(sheet): Omit<EffectInput, 'id' | 'source'>;
  resource?(sheet): ResourceInput;
  definition?: Omit<EffectDefinition, 'id'>;
}

function swapInitiative(state, id, ally): state; // avant le premier tour

// Sur un combattant, sans état ni dés :
(createCombatant, combatantOf, wield, freeHands, currentSpeed, movementLeft);
(applyEffect, endEffect, addCondition, removeCondition, exhaust);
(currentArmorClass, afterFight);
(movementCost, staysAloft, canSee, coverBonus, controllerOf, ridersOf);

// Dans le pipeline d'un jet :
(reactInRoll, spendInRoll, leftInRoll);

(takeDamage, regainHitPoints, grantTemporary);
(failDeathSave, passDeathSave, stabilize, isDying, revive);

// Les dangers et les besoins, toujours enregistrés :
(ignite, extinguish, stopBreathing, breatheAgain, breathRounds);
(endDay, dailyNeed); // une fois par jour

// Les repos, hors d'un combat :
(shortRest, longRest); // (combat, ctx, id) → { hours, finished, dice }
passTime(combat, ctx, id, duration): void;
(hitDice, hitDiceOf, hitDiceLeft); // des ressources, 'hit-dice:d10'
(fallAsleep, stopSleeping); // pour change

// Les poisons, dont le catalogue est donné par le jeu :
(poisonTraits, expose, coat, shakeAwake, curePoison, harvestPoison);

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
- **Pousser est un événement** (`combat.pushed`) : `combat` ne connaît pas les positions. `placement` fait bouger la créature tout de suite, avant que son cavalier ne tombe à côté d'elle.
- **Esquiver ne gêne pas un attaquant que l'on ne voit pas**, qu'il soit invisible, dans le noir (`unseen`), ou que la cible soit aveuglée.
- **`leaveReach` est à part de `move`** : un déplacement refusé déferait les attaques d'opportunité qu'il a provoquées. Le jeu l'appelle avant, et `move` refuse ensuite de lui-même si la créature est tombée.
- **La main qui empoigne est comptée d'après l'effet** posé sur la cible, sans autre champ à tenir à jour. L'empoignade d'un monstre, sans `hand`, n'en occupe pas.
- **L'empoignade finit dans `change`** quand son auteur est neutralisé : c'est le seul passage pour ce qui peut l'être.
- **La cible d'une empoignade prend sa meilleure sauvegarde**, sauf choix contraire (`save`).
- **Être caché, c'est être invisible**, comme dans les règles de 2024, avec le total du test comme difficulté pour être trouvé.
- **Assommer se décide avant le jet**, et non au moment de tomber à 0 : le résultat est le même, sans question de plus.
- **Un déplacement préparé** donne un effet jusqu'à la fin du tour en cours, qui permet `move` hors de son tour.
- **Un seul tour à la fois** : `turn.run` valide le tour entier. Le jeu attend le joueur dans son middleware.
- **Une seule réserve de déplacement** pour toutes les vitesses : ce qui est utilisé avec l'une se soustrait des autres, comme le veut la règle. Foncer ajoute une fois la vitesse utilisée.
- **Grimper et nager utilisent la vitesse spéciale dès qu'il y en a une**, même quand marcher irait plus loin malgré le surcoût. Le cas demanderait une option de plus, pour très peu de créatures.
- **`combat` ne sait pas qui est en l'air** : `staysAloft` répond, et le jeu, qui connaît la hauteur, appelle `fall`.
- **L'élan est déclaré par le jeu** (`running`) et vérifié à moitié : il faut s'être déplacé de 10 pieds à ce tour, mais pas forcément juste avant le saut.
- **`canSee` est la seule question de vue**, pour l'attaque, l'attaque d'opportunité et le tir de près. La vision aveugle ignore l'aveuglement et l'invisibilité ; la vision véritable, la seconde seulement.
- **L'abri est un champ de l'attaque** (`cover`), pas une `difficulty` à calculer : l'abri total peut ainsi refuser l'attaque, et `space` n'a qu'à le remplir.
- **`underwater` est dans l'état**, car il touche aussi les dégâts de feu, que l'attaque ne voit pas toujours.
- **Une monture contrôlée a la place juste avant son cavalier**, avec son initiative (`moveBefore`, de `turn`). Ses effets et sa réserve suivent ainsi les phases habituelles : esquiver dure jusqu'à son tour suivant. Placée après, elle perdrait son esquive aussitôt ; retirée des tours, ses sauvegardes répétées n'auraient plus lieu. Elle ne fait rien à sa place, et agit au tour du cavalier.
- **Monter rend ses actions à la monture**, sauf sa réaction : les règles la laissent agir au tour même où on la monte.
- **`knockProne` et `push` sont des méthodes**, et non des fonctions pour `change` : le cavalier fait une sauvegarde, donc un jet. Une condition `prone` posée par `change` ne le secoue pas.
- **Le cavalier d'une monture qui meurt ou s'évanouit** descend sans jet ni chute : c'est `change` qui l'apprend, et il ne lance rien.
- **`revive` est une fonction pour `change`** : le seul passage qui fait quitter les tours est aussi celui qui les rend.
- **Le mécanisme des traits est ici, leur contenu dans `srd`.** `combatantOf` et `Combat` reçoivent le même objet `traits` : l'un y prend les effets et les ressources, l'autre les définitions. Un jeu y ajoute les siens.
- **Un trait est un effet permanent**, sous le nom qu'il a sur la fiche. Ses utilisations sont une ressource du même nom.
- **`onHurt` est un moment sur l'état**, après la perte de points de vie : une riposte y est possible, ce que le pipeline des dégâts, qui ne travaille que sur le jet, ne permet pas.
- **`onWitnessed` concerne un tiers.** Les témoins et leur distance sont écrits sur le test avant qu'il soit lancé, car son pipeline n'atteint pas l'état.
- **Survivre à 0 point de vie se décide dans le jet de dégâts** (`survives`), avant de tomber : la créature ne lâche donc ni son arme ni qui elle empoigne.
- **Ce qui sert une fois par tour est une ressource**, rendue au début de tout tour (`each-turn`), et non un compteur à part.
- **`blast` lance les dégâts une fois** et fait faire une sauvegarde à chaque cible. Les sorts de zone de [`magic`](magic.md) font de même.
- **`followUp`, dans le budget**, dit que l'action Attaquer a eu lieu à ce tour. Il reste vrai jusqu'à sa fin : que la suite vienne « juste après » est laissé au jeu.
- **`swapInitiative` est une fonction sur l'état**, et non une question posée par `begin` : le joueur voit tout l'ordre avant de choisir.
- **Une monture ou un cavalier dont la taille ne convient plus** se séparent.
- **La vitesse compte l'armure et la charge** (lot 8) : 10 pieds de moins sans la force exigée, 5 pieds au plus en surcharge (`overloaded`).
- **`changeShield` prend l'action Utiliser**, et une main libre. Changer d'armure prend des minutes : c'est hors d'un combat.
- **Des fonctions à part, pas des méthodes**, pour les poisons et les dangers : `Combat` ne grandit pas à chaque règle. Elles passent par `action`, donc un refus les défait.
- **Le feu et le manque d'air sont enregistrés d'office** : aucun jeu n'a à les demander, et ils n'ont pas de catalogue.
- **Les règles des poisons sont ici, leur liste dans `srd`.** Un poison est une donnée ; `poisonTraits` en tire les définitions, pour ceux du SRD comme pour ceux d'un jeu.
- **`outside` rejoue les mêmes actions hors d'un combat** : un état sans tour, où rien ne se paie. Une potion bue au calme n'a pas besoin d'une seconde fonction.
- **`happen` annonce un événement par son nom** : l'aube, minuit, un repos. Les effets agissent d'abord, puis ceux que l'événement termine finissent. Les repos s'en servent.
- **La première blessure délivre le poison d'une lame**, et l'enduit part avec elle. Une munition enduite part la première, et se perd qu'elle touche ou non.
- **`whole`** marque des dégâts qu'une sauvegarde ne réduit pas : l'huile en flammes en ajoute 5 à un feu qui, lui, peut l'être.
- **L'épuisement de la faim et celui de la soif sont deux effets** : boire ne rend pas ce que la faim a pris.
- **Les repos sont ici, pas dans un package à part** : ils ne font que changer des combattants, comme `endDay`, et n'ont besoin de rien d'autre.
- **Les dés de vie sont des ressources**, une par nombre de faces : le repos long les rend comme les autres, et un monstre en a aussi.
- **Chaque dé de vie est un `choice`**, demandé après le résultat du précédent, comme le veut la règle. Le soin passe par `heal` : un effet peut l'empêcher.
- **Un repos fait passer ses heures** pour la créature. Sinon le jeu devrait compter 8 heures à côté, et un effet d'une heure leur survivrait.
- **L'attente de 16 heures et le repos interrompu sont des effets** (`rested`, `broken-rest`) : ils finissent avec le temps, sans horloge.
- **L'interruption est dite par le jeu** (`interruptedAfter`), après coup : lui seul sait quand vient l'ennemi. Un second appel reprend le repos.
- **`happen` passe avant les soins du repos long** : un effet que le repos termine ne garde plus ni blessures ni épuisement.
- **Le sommeil est à part** (`fallAsleep`) : il ne sert que si l'on est surpris. Les 6 heures de sommeil et les tours de garde sont laissés au jeu.
- **La concentration est ici, et non dans `magic`** : ce sont les dégâts, la mort et le temps qui la rompent. Le [design de `magic`](magic.md) dit pourquoi elle est un effet.
- **La marque d'un sort (`spell`) suit les tests et les dégâts**, avec son identifiant et son niveau, pour les capacités qui n'aident que les sorts, ou aussi les sorts.
- **Tout jet d'attaque passe par `strike`**, avec une arme ou un sort, puis par le pipeline `attacked`. `onAttacked` y lit et y change `pending.test`, et non plus l'attaque d'une arme : Bouclier vaut donc contre les deux.
- **Viser et tomber ont leur pipeline** (`aim`, `fall`), sur tout l'état : Sanctuaire fait perdre l'attaque ou le sort avant le jet, Chute de plume se lance avant les dégâts. `strike` demande `aim` tout seul ; un sort sans jet d'attaque appelle `isWarded`.
- **Une cible sur un autre plan est un refus** (`combat.away`), dans les deux sens. Une zone la laisse de côté.
- **Un effet dépensé avec un jet s'écrit dans `spent`**, comme une ressource (`{ effect }`) : le combat le marque quand le jet est appliqué, jamais avant.
- **Les points de vie maximum suivent les effets dans `change`** : ce qui monte en donne autant, ce qui redescend n'en retire qu'au-dessus du maximum.
- **Un maximum de points de vie réduit est un effet** (`withered`), qui finit avec un repos long. `change` reste seul à écrire le maximum : tout ce qui le monte ou le baisse se compte au même endroit.
- **Un terrain difficile peut être un nombre** : autant de pieds en plus pour chaque pied, pour des épines qui coûtent quatre fois le déplacement.
- **`survives: 'always'`** garde à 1 point de vie même qui mourrait sur le coup, pour Protection contre la mort.
- **Tuer sans dégâts est à part** (`kill`) : ni les points de vie temporaires ni les résistances ne comptent. Un effet `outlives` finit à la place, pour Protection contre la mort.
- **`certain` marque des dégâts que rien ne réduit**, ni résistance ni immunité : ceux d'un souhait.
- **Jouer encore est une affaire de tour** : `playAgain` vient de `@fdw-tgk/turn`, et `combat` ne fait que le passer.
- **`onSourceTurnStart` agit au tour de qui a posé l'effet** : il reçoit son porteur, qui n'est pas celui qui joue.
