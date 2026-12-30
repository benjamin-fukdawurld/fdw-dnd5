# `@fdw-dnd5/magic`

Statut : étapes 1 et 2 du lot 9 implémentées le 30 décembre 2026 (l'incantation, les emplacements et la concentration, puis la magie sur la carte). Restent les réactions, la dissipation et le choix des sorts (étape 3) : voir la [roadmap](../roadmap.md).

Le package lance des sorts dans un [combat](combat.md), ou en dehors avec `Combat.outside`. Les règles viennent du PDF officiel du SRD 5.2.1.

**Hors périmètre** :

- le catalogue ([`srd/spells`](srd.md), complété au lot 10) ;
- le nombre de sorts préparés et le moment d'en changer, propres à chaque classe (lot 11) ;
- le consentement d'une cible et le retrait des matériaux consommés, laissés au jeu ;
- l'interruption d'un repos par un sort : un repos est un seul appel, le jeu la donne avec `interruptedAfter`.

## L'API

```ts
class Magic<C extends CombatState> {
  constructor(combat: Combat<C>, spells: Spells);
  pipeline; // sur l'état, avec `pending.casting`
  cast(ctx, id, spell, request?): Promise<Result<Casting>>;
  dismiss(ctx, id, spell);
  plan(ctx, id, spell, request?): CastingPlan; // sans rien lancer
  affect(ctx, plan, targets, { unavoidable }?): Promise<Result<SpellOutcome[]>>;
}

class MapMagic<C extends SpaceState> {
  constructor(space: Space<C>, spells: Spells);
  magic: Magic<C>;
  cast(ctx, id, spell, request?: MapCastRequest): Promise<Result<MapCasting>>;
  move(ctx, id, spell, to);
  dismiss(ctx, id, spell);
}

castOrder; // check, act, expend, resolve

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
- **`expend` vient après `act`** : ce qui arrête une incantation entre les deux épargne l'emplacement, comme le veut Contresort (étape 3), mais pas l'action.
- **Des projectiles plus nombreux que les cibles se répartissent à tour de rôle.** Ceux qui touchent une même créature sont une seule blessure, donc une seule sauvegarde de concentration.
- **Une cible que le sort ne peut pas affecter n'est pas un refus** : l'emplacement est dépensé, et elle est `affected: false`. Le lanceur ne le savait pas.
- **Le jeu dit `materials: true`** quand le lanceur a les matériaux eux-mêmes. Aucun focaliseur ne remplace un matériau qui a un prix ou qui est consommé. L'inventaire n'est pas touché.
- **Un sort qui rompt sa propre concentration s'arrête là.** Un lanceur paralysé par sa propre Immobilisation ne touche pas les cibles suivantes. Les combats tirés au hasard l'ont révélé.
- **Une incantation longue, hors combat, ne fait passer le temps que pour le lanceur.** En combat, elle est refusée (`combat.too-long`) jusqu'à l'étape 3.
- **`MapMagic` enveloppe `Magic`**, comme `Space` enveloppe `Combat` : la carte reste facultative, et la demande n'a plus de `distance` ni d'abri à donner. Le package dépend donc de `space`, qui ne connaît pas la magie.
- **Ce qu'une zone refait est le sort lui-même.** `affect` rejoue la sauvegarde et les dégâts sur une cible, au niveau et avec la difficulté de l'incantation, gardés dans les `data` de la zone.
- **`plan` sépare le niveau des cibles** : la taille d'une zone dépend de l'emplacement, et ses cibles dépendent de sa taille.
- **La zone est posée après ses premiers effets.** Un lanceur pris dans son propre sort peut perdre sa concentration aussitôt : il ne laisse alors rien.
- **Un sort qui dure sur la carte n'est pas tenu par ses cibles** : la concentration continue même si personne n'est dedans.
- **`prone` est à part de `effect`** : une créature qui se relève n'a plus rien du sort sur elle.
- **Un mur entre le lanceur et le point** fait naître la zone de son côté, au coin, au bord ou au centre de case le plus loin en vue.
