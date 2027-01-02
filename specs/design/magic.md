# `@fdw-dnd5/magic`

Statut : implémenté le 30 décembre 2026 (lot 9), en trois étapes : l'incantation, les emplacements et la concentration ; la magie sur la carte ; les réactions, la dissipation, les incantations longues et les sorts préparés d'avance. Complété le même jour (lot 10, étape 1) par ce que demandent les sorts des niveaux 0 à 3, puis le 31 décembre 2026 (étape 2) par ceux des niveaux 4 à 6, et le 1er janvier 2027 (étape 3) par ceux des niveaux 7 à 9. Le choix des sorts à la création est dans [`character`](character.md).

Le package lance des sorts dans un [combat](combat.md), ou en dehors avec `Combat.outside`. Les règles viennent du PDF officiel du SRD 5.2.1.

**Hors périmètre** :

- le catalogue ([`srd/spells`](srd.md), dont le lot 10 complète les niveaux 4 à 9) ;
- le nombre de sorts préparés et le moment d'en changer, propres à chaque classe (lot 11) ;
- le consentement d'une cible et le retrait des matériaux consommés, laissés au jeu ;
- l'interruption d'un repos par un sort : un repos est un seul appel, le jeu la donne avec `interruptedAfter`.

## L'API

```ts
class Magic<C extends CombatState> {
  constructor(combat: Combat<C>, spells: Spells);
  pipeline; // sur l'état, avec `pending.casting`
  cast(ctx, id, spell, request?): Promise<Result<Casting>>;
  ready(ctx, id, spell, { trigger, source?, slot?, free?, materials? });
  release(ctx, id, { targets?, distance?, aimedAt? }): Promise<Result<Casting | null>>;
  dismiss(ctx, id, spell);
  again(ctx, id, spell, { targets?, distance?, option? }?): Promise<Result<Casting>>;
  undo(ctx, id, spell, { target?, situation? }?): Promise<Result<CombatTest | null>>;
  map: MagicMap<C> | null; // posé par MapMagic
  plan(ctx, id, spell, request?): CastingPlan; // sans rien lancer
  produce(ctx, id, spell, request?): Promise<Result<Casting>>; // sans rien payer
  planProduced(state, id, spell, request?): CastingPlan;
  affect(ctx, plan, targets, { unavoidable, deeds, favored }?): Promise<Result<SpellOutcome[]>>;
}

class MapMagic<C extends SpaceState> {
  constructor(space: Space<C>, spells: Spells);
  magic: Magic<C>;
  cast(ctx, id, spell, request?: MapCastRequest): Promise<Result<MapCasting>>;
  ready(ctx, id, spell, request);
  release(ctx, id, request);
  again(ctx, id, spell, request?);
  move(ctx, id, spell, to);
  dismiss(ctx, id, spell);
  produce(ctx, id, spell, request?);
  trigger(ctx, key); // ce qui attend : un symbole, un glyphe
  peel(ctx, key); // la couche suivante d'un mur prismatique
}

castOrder; // check, act, react, expend, resolve
readiedOf(combatant); // le sort retenu, et son déclencheur

// Les emplacements, qui sont des ressources :
(spellSlots, spellSlotsOf, slotName, highestSpellLevel);
// La préparation :
(findSpell, preparationIssues);
// Les nombres :
(spellDifficulty, spellAttackBonuses, spellAttackTest, cantripGrowth);
```

Dans `combat` : `magic` (l'action Magie), `concentrate`, `concentrationOf`, `endConcentration`, `holdsNothing`. Dans `character` : `Creature.spellcasting`. Dans `effects` : `heldBy`, `mute`, les événements `targeted`, `casts` et `speaks`.

## Les décisions

- **La concentration est dans `combat`**, car ce sont les dégâts, la mort et le temps qui la rompent. Tout le reste est dans `magic`. Une capacité qui n'est pas un sort peut donc s'en servir.
- **La concentration est un effet, ses conséquences aussi.** Ceux-ci portent `heldBy`, l'identifiant de qui se concentre. Les deux sens sont tenus au même endroit, `change` : la concentration perdue retire ses effets, et le dernier effet retiré y met fin.
- **Ce qu'une créature lance est sur sa fiche** (`spellcasting`), pas dans une option de `Magic` : cela marche aussi hors d'un combat, et se sauvegarde avec elle. Une entrée par origine, chacune avec sa caractéristique et son focaliseur.
- **Un sort est une donnée.** Seule sa `definition` est du code, pour ce qui agit sur les jets. Ce qui est rempli dit ce qu'il fait : une attaque, une sauvegarde, des dégâts, des soins, un effet.
- **Un emplacement par tour est un effet** sur le lanceur, jusqu'à la fin du tour en cours, quel qu'il soit : une réaction au tour d'un autre peut en dépenser un. Un sort gratuit ou un rituel ne compte pas.
- **L'emplacement par défaut est le plus bas qui suffit**, celui du pacte d'abord à égalité, puisqu'il revient plus vite.
- **`expend` vient après `act`** : ce qui arrête une incantation entre les deux épargne l'emplacement, comme le veut Contresort, mais pas l'action.
- **Des projectiles plus nombreux que les cibles se répartissent à tour de rôle.** Ceux qui touchent une même créature sont une seule blessure, donc une seule sauvegarde de concentration.
- **Une cible que le sort ne peut pas affecter n'est pas un refus** : l'emplacement est dépensé, et elle est `affected: false`. Le lanceur ne le savait pas.
- **Le jeu dit `materials: true`** quand le lanceur a les matériaux eux-mêmes. Aucun focaliseur ne remplace un matériau qui a un prix ou qui est consommé. L'inventaire n'est pas touché.
- **Un sort qui rompt sa propre concentration s'arrête là.** Un lanceur paralysé par sa propre Immobilisation ne touche pas les cibles suivantes. Les combats tirés au hasard l'ont révélé.
- **Une incantation longue, hors combat, ne fait passer le temps que pour le lanceur.** En combat, voir plus bas.
- **`MapMagic` enveloppe `Magic`**, comme `Space` enveloppe `Combat` : la carte reste facultative, et la demande n'a plus de `distance` ni d'abri à donner. Le package dépend donc de `space`, qui ne connaît pas la magie.
- **Ce qu'une zone refait est le sort lui-même.** `affect` rejoue la sauvegarde et les dégâts sur une cible, au niveau et avec la difficulté de l'incantation, gardés dans les `data` de la zone.
- **`plan` sépare le niveau des cibles** : la taille d'une zone dépend de l'emplacement, et ses cibles dépendent de sa taille.
- **La zone est posée après ses premiers effets.** Un lanceur pris dans son propre sort peut perdre sa concentration aussitôt : il ne laisse alors rien.
- **Un sort qui dure sur la carte n'est pas tenu par ses cibles** : la concentration continue même si personne n'est dedans.
- **`prone` est à part de `effect`** : une créature qui se relève n'a plus rien du sort sur elle.
- **Un mur entre le lanceur et le point** fait naître la zone de son côté, au coin, au bord ou au centre de case le plus loin en vue.

Les réactions :

- **`Magic` propose lui-même les sorts lancés en réaction**, d'après leur `trigger` (`hit`, `hurt`, `casting`). Le jeu n'a qu'à répondre. Un sort sans `trigger` se lance à la main, au moment que le jeu choisit.
- **Seul un sort qui peut être lancé est proposé** : l'incantation est essayée à blanc, avec toutes ses règles. Aucune seconde liste de conditions n'est à tenir à jour.
- **Deux questions, `reaction` puis `choice`** : la seconde ne vient que si plusieurs emplacements conviennent. La réponse par défaut est l'utilisation gratuite, puis l'emplacement le plus bas.
- **Contresort a son étape, `react`**, entre `act` et `expend` : l'action est déjà payée, l'emplacement pas encore.
- **L'emplacement du lanceur est mis de côté pendant que les autres réagissent.** Il ne peut donc pas contrer à son tour avec un second. Un allié le peut.
- **Une utilisation gratuite est perdue si le sort est contré** : la règle n'épargne qu'un emplacement.

La dissipation :

- **Elle lit le `level` des effets**, que `Magic` y écrit. Un effet sans niveau n'est pas un sort.
- **Elle n'agit que sur sa cible** : les autres créatures d'une Bénédiction la gardent.
- **Une zone se vise par sa clé** (`aimedAt`). Celle qui suit une créature finit avec les sorts de cette créature. `MagicMap` est ce que `Magic` demande à la carte, sans la connaître.

Le temps :

- **Une incantation longue est une concentration**, dont les `data` gardent ce qui reste. Rien de neuf n'est à sauvegarder, et tout ce qui rompt une concentration l'interrompt. Elle finit d'elle-même si un tour passe sans l'action.
- **Le jeu rappelle `cast` à chaque tour**, au lieu d'une seconde méthode. Les cibles sont celles du dernier appel, quand le sort agit.
- **Un sort retenu est une concentration aussi**, comme le dit la règle. Il est lancé, donc payé et contrable, à `ready` ; ses cibles viennent à `release`.

Le catalogue (lot 10, étape 1) :

- **Ce que fait un sort est un type à part, `SpellDeeds`**, que reprennent ses variantes : ce que le lanceur choisit (`options`), ce qui change à un niveau (`from`), ce qu'il fait ensuite (`then`) et ce qu'il refait (`again`). Une variante ne dit que ce qu'elle change. `shape` les assemble une fois, avant les cibles.
- **`again` relance le même sort**, avec le niveau, la difficulté et l'option de son incantation, gardés dans les `data` de la concentration ou de l'effet. Une seule méthode vaut pour frapper encore, passer à une autre cible ou recommencer une métamorphose.
- **`undo` est l'action de qui subit** : le test et qui peut le faire sont dans le sort (`undone`), la difficulté dans l'effet.
- **Un châtiment est un sort proposé après un coup** (`trigger: 'strike'`), une action bonus, dont les dégâts rejoignent ceux de l'attaque avant le jet : un coup critique les double. La question est un seul `choice`, celui de l'emplacement.
- **Un sort lancé avec une arme passe par `Combat.attack`** : les bottes, les munitions et les effets sur les attaques comptent sans rien réécrire.
- **Une cible qui n'est pas une créature n'est pas demandée** (`targets.object`) : le moteur ne connaît ni les objets ni les lieux. Le sort coûte ce qu'il doit, et le jeu fait le reste.
- **`willing` est dit par le jeu**, cible par cible : lui seul sait qui accepte.
- **Une zone portée (`on`) suit la créature**, pas l'objet : poser l'objet, c'est `space.areas.attach(ctx, key, null)`.

Les niveaux 4 à 6 (lot 10, étape 2) :

- **`onCaster` est à part de `effect`** : ce que le lanceur a pendant le sort n'est pas ce que subissent les autres. `endures` garde la concentration même si personne n'est touché.
- **Seul le sort visé par son nom peut briser une zone** (`breaks`) : Désintégration détruit un Mur de force, que rien ne dissipe (`undispellable`). C'est la même demande que pour une dissipation, `aimedAt`.
- **Une sauvegarde peut être réglée d'avance** (`mode` rend `'success'` ou `'failure'`) : une plante face à Flétrissement ne lance rien.
- **Un sort arrêté par un globe l'est à l'arrivée**, cible par cible, et non à l'incantation : une boule de feu touche encore qui est dehors. Il a coûté son emplacement.
- **`typed` est une question de la demande** (`types`) : une zone ne la pose pas elle-même, et une demande sans types plante. Elle vaut aussi pour qui est là quand la zone apparaît.
- **`worth` compte les dégâts dans les `data` de la zone** : le Gardien de la foi disparaît sans horloge ni second état.
- **`single` lit qui porte déjà l'effet** : un esprit élémentaire qui tient quelqu'un n'attrape personne d'autre.
- **`since` retient le tour où l'effet est venu.** Un effet posé au début d'un tour n'agit pas une seconde fois dans le même début de tour.
- **Un accident de téléportation ne déplace personne** (`mishap`) : la place prise se découvre en y allant, et le sort est dépensé.

Les niveaux 7 à 9 (lot 10, étape 3) :

- **`produce` n'est pas une incantation** : pas d'action, pas d'emplacement, pas de composante, pas de contresort. C'est ce que demandent Souhait, puis les objets magiques du lot 13 et les pièges du lot 14.
- **`facing` décide cible par cible**, avec le lanceur de dés : Parole divine lit les points de vie, Rayons prismatiques tire un rayon. Il rend des `SpellDeeds`, donc tout ce qu'un sort sait déjà faire.
- **`favors` est un second sort dans le premier**, pour ceux que la demande nomme (`favored`) : Invocation de céleste soigne les uns et brûle les autres.
- **`as` donne à un effet son propre nom**, quand un sort en laisse plusieurs. Cet effet n'est pas au catalogue des sorts : `undispellable` ne le protège pas.
- **Les tours d'une zone sont des données** (`rounds`) : Tempête vengeresse et Tsunami n'ont pas de code. Le dernier round continue.
- **Ce qui attend est une zone qui n'agit pas** (`waits`), jusqu'à `trigger`. Le glyphe du niveau 3 y passe aussi.
- **Chaque action de la carte règle ce que ses zones laissent** (`act`) : une boule de feu à retardement explose dans l'action qui y a mis fin, même quand c'est une concentration remplacée.
- **`undispellable` peut être un niveau** : seule une dissipation de niveau 9 ouvre une prison.
