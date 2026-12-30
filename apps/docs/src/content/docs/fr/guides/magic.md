---
title: La magie
description: Les emplacements de sort, l'incantation, les composantes et la concentration, avec @fdw-dnd5/magic.
sidebar:
  order: 13
---

`@fdw-dnd5/magic` lance des sorts dans un [combat](/fdw-dnd5/fr/guides/combat/), ou en dehors. Les sorts sont des données, que votre jeu fournit ; [`@fdw-dnd5/srd/spells`](#les-sorts) en a quelques-uns pour commencer.

```ts
import { Magic, spellSlots } from '@fdw-dnd5/magic';
import { SPELLS } from '@fdw-dnd5/srd/spells';

const magic = new Magic(combat, SPELLS);

// Dans un tour, ou dans `combat.outside` :
const run = await magic.cast(ctx, 'mira', 'fireball', {
  distance: 60,
  targets: ['orc', 'goblin'],
});
```

## Le lanceur

Ce qu'une créature sait lancer est sur sa fiche, avec une entrée pour chaque classe ou trait qui donne des sorts. Ses emplacements sont des ressources.

```ts
const mira = createCharacter({
  id: 'mira',
  abilities,
  classes: [{ name: 'wizard', hitDie: 6, level: 5 }],
  spellcasting: [
    {
      id: 'wizard',
      ability: 'intelligence',
      cantrips: ['fire-bolt'],
      prepared: ['magic-missile', 'fireball'],
      book: ['magic-missile', 'fireball', 'detect-magic'],
      focus: 'crystal',
    },
  ],
});
const resources = spellSlots([{ progression: 'full', level: 5 }]);
```

- **`focus`**, le focaliseur, remplace les composantes matérielles d'un sort. `'worn'` ne demande pas de main, comme une amulette. L'identifiant d'une arme en main ou du bouclier en fait le focaliseur. Tout autre nom, dont `'pouch'` (la sacoche à composantes), se prend dans une main libre.
- **`free`** donne des sorts sans emplacement : pour chacun, la ressource qu'il dépense. Lancez-les avec `{ free: true }`.
  Une fiche faite par [`resolveBuild`](/fdw-dnd5/fr/guides/creation/#les-sorts) les a déjà.
- **`level`** fait progresser les sorts mineurs d'un monstre. Un personnage a le niveau de ses classes.

`spellSlots` additionne les classes : `'full'` pour le barde, le clerc, le druide, l'ensorceleur et le magicien, `'half'` pour le paladin et le rôdeur, et `'pact'` pour l'occultiste, dont les emplacements sont à part et reviennent avec un repos court. `spellSlotsOf(resources)` les liste, avec ce qui reste.

### Préparer ses sorts

`preparationIssues` dit ce qui ne va pas dans une nouvelle liste ; rien si elle convient. Le moment où la liste peut changer, à un repos long ou à un nouveau niveau, revient à votre jeu.

```ts
const issues = preparationIssues(source, ['fireball', 'magic-missile'], {
  spells: SPELLS,
  count: 9, // dans la table de la classe
  highest: highestSpellLevel({ progression: 'full', level: 5 }),
});
```

## Lancer un sort

| Dans la demande | Ce qu'il dit                                                                           | Par défaut                            |
| --------------- | -------------------------------------------------------------------------------------- | ------------------------------------- |
| `targets`       | Des identifiants, ou `{ id, distance, cover, unseen, situation }`                      | Le lanceur, pour un sort sur soi-même |
| `distance`      | Jusqu'au point d'origine d'une zone                                                    | Non vérifiée                          |
| `slot`          | L'emplacement à dépenser : `slotName(3)`, ou `slotName(3, { pact: true })`             | Le plus bas qui suffit                |
| `ritual`        | Sans emplacement, 10 minutes de plus ; depuis le `book` aussi                          | `false`                               |
| `free`          | Sans emplacement, avec une utilisation de ce qui donne le sort                         | `false`                               |
| `materials`     | Le lanceur a les composantes elles-mêmes ; votre jeu retire celles qui sont consommées | `false` : le focaliseur seulement     |
| `source`        | Quelle entrée de `spellcasting`                                                        | La première qui a le sort             |
| `aimedAt`       | La clé d'une zone de la carte, à la place de `targets`, pour un sort qui dissipe       | Aucune                                |

La distance d'une cible est celle de la carte, ou 5 pieds sans carte : donnez-la alors. Pour une zone, votre jeu dit qui est dedans : [`creaturesIn`](/fdw-dnd5/fr/guides/space/#les-zones-deffet) les trouve. Des projectiles ou des rayons plus nombreux que les cibles se répartissent entre elles, à tour de rôle.

Le résultat donne le niveau (`level`) auquel le sort est lancé, sa `difficulty`, et ce qu'il a fait à chaque cible : `affected`, et le `test`, les `damage` ou le `healing`.

Un emplacement plus haut renforce le sort tout seul. Le niveau du lanceur fait de même pour un sort mineur.

### Les refus

| Code                                                              | Raison                                                   |
| ----------------------------------------------------------------- | -------------------------------------------------------- |
| `combat.not-prepared`                                             | Il ne fait pas partie de ses sorts                       |
| `combat.no-slot`                                                  | Plus d'emplacement assez haut                            |
| `combat.slot-used`                                                | Un emplacement a déjà servi à lancer un sort à ce tour   |
| `combat.armored`                                                  | Dans une armure qu'il ne maîtrise pas                    |
| `combat.no-component`                                             | `verbal`, `somatic` (pas de main libre) ou `material`    |
| `combat.not-readied`                                              | On ne se tient prêt qu'avec un sort qui prend une action |
| `combat.too-many-targets`                                         | Plus que le sort n'en prend à ce niveau                  |
| `combat.out-of-range`, `.covered`, `.unseen`, `.charmed`, `.dead` | La cible                                                 |

Une créature que le sort ne peut pas affecter n'est pas un refus : l'emplacement est dépensé, et rien ne lui arrive. Savoir si une cible est consentante revient à votre jeu.

## La concentration

C'est un effet sur le lanceur. Elle finit :

- quand il commence à lancer un autre sort qui en demande une ;
- après une sauvegarde de constitution ratée, que tous les dégâts demandent ;
- quand il est neutralisé ou meurt ;
- quand il le veut : `magic.dismiss(ctx, id, spell)`, qui met aussi fin à un sort sans concentration ;
- quand le sort n'a plus aucune cible.

Ce que le sort a fait finit avec elle. Pour autre chose qu'un sort, `concentrate(combat, ctx, id, { on: 'my-feature' })` fait de même : posez ses effets avec `heldBy: id`. Ces fonctions sont dans `@fdw-dnd5/combat`, avec `concentrationOf(combatant)`. La sauvegarde a pour `purpose` `'concentration'`, pour une capacité qui l'aide.

## Les réactions

`Magic` propose un sort lancé en réaction quand son moment vient. Le `decide` du `Combat` répond : d'abord à une `reaction`, puis à un `choice` si plusieurs emplacements peuvent le payer.

| Sort                    | Quand il est proposé                                                               |
| ----------------------- | ---------------------------------------------------------------------------------- |
| Bouclier                | Une attaque touche, avec une arme ou un sort, ou un Projectile magique va le faire |
| Contresort              | Quelqu'un en vue, à 60 pieds au plus, lance un sort qui a des composantes          |
| Représailles infernales | Quelqu'un en vue, à 60 pieds au plus, vient d'infliger des dégâts                  |

Seul un sort qui peut vraiment être lancé est proposé : il faut une réaction, un emplacement, une main libre, la portée. Sans carte, la distance d'une cible est celle de la demande.

- Après Bouclier, l'attaque est comparée à la nouvelle classe d'armure : elle peut rater.
- Une incantation contrée a un `counteredBy`, et rien n'arrive aux cibles. L'action est perdue, pas l'emplacement ; une utilisation de `free` est perdue.
- Un allié peut contrer un Contresort. Le lanceur ne le peut pas avec un emplacement : il en a déjà engagé un à ce tour.

## Dissiper la magie

Dissipation de la magie met fin aux sorts en cours sur sa cible. Ceux de son niveau ou en dessous finissent aussitôt. Pour chacun de ceux au-dessus, le lanceur fait un test de caractéristique, de difficulté 10 + le niveau du sort. Le résultat les liste dans `dispelled` : le sort (`spell`), son auteur (`source`), son niveau (`level`), le `test`, et s'il a pris fin (`ended`).

Une Bénédiction finit sur cette cible seulement ; les autres la gardent. Sur une carte, la zone qui suit une créature finit avec le reste. Pour une zone posée au sol, donnez sa clé :

```ts
await magic.cast(ctx, 'mira', 'dispel-magic', { aimedAt: 'fog-cloud:orc' });
```

## Prendre plus d'une action

En combat, une incantation d'une minute ou plus prend l'action Magie de chaque tour : 10 pour une minute, 100 pour un rituel. Rappelez `cast` à chaque tour, avec le même sort. Tant que le résultat a un `left`, le nombre d'actions encore à venir, rien ne s'est produit.

Le lanceur se concentre pendant ce temps. L'incantation est perdue si la concentration finit, ou si un tour passe sans cette action. L'emplacement est dépensé tout à la fin, sur les cibles du dernier appel.

## Se tenir prêt à lancer un sort

```ts
await magic.ready(ctx, 'mira', 'fire-bolt', { trigger: "La porte s'ouvre" });
// Au tour de l'orc, qui l'ouvre :
const run = await magic.release(ctx, 'mira', { targets: ['orc'] });
```

`ready` prend l'action et l'emplacement, et retient le sort par la concentration jusqu'au prochain tour du lanceur. `release` propose la réaction, puis lance le sort ; la valeur est `null` si le lanceur préfère attendre. Si la concentration finit avant, le sort est perdu, avec son emplacement. `readiedOf(combatant)` donne le sort retenu et son déclencheur, `readied`.

## Hors d'un combat

Dans [`combat.outside`](/fdw-dnd5/fr/guides/gear/#hors-dun-combat), une incantation longue fait passer son temps pour le lanceur seulement. Un sort autre qu'un sort mineur interrompt un repos : dites-le à [`longRest`](/fdw-dnd5/fr/guides/rests/#un-repos-interrompu).

## Sur une carte

Avec une [carte](/fdw-dnd5/fr/guides/space/), `MapMagic` prend la place de `Magic`. Il calcule les distances, les abris, qui voit qui et qui est dans une zone, et laisse sur la carte les zones qui durent.

```ts
import { MapMagic } from '@fdw-dnd5/magic';

const magic = new MapMagic(space, SPELLS);

await magic.cast(ctx, 'mira', 'fire-bolt', { targets: ['orc'] });
const run = await magic.cast(ctx, 'mira', 'fog-cloud', { at: { x: 6, y: 4 } });
if (run.status === 'success') run.value.area; // 'fog-cloud:mira', dans `space.areas`
```

La demande est celle de `Magic`, sans `distance`, et avec :

| Dans la demande | Ce qu'il dit                                                                                                                                  |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `targets`       | Des identifiants, ou `{ id, situation }` ; pas pour une zone                                                                                  |
| `at`            | Où la zone commence, ou ce que vise un cône, un cube ou une ligne partant du lanceur : un point de la grille, ou l'identifiant d'une créature |
| `toward`        | Vers où va un mur ou un cube depuis là ; à l'opposé du lanceur par défaut                                                                     |
| `length`        | Celle d'un mur, s'il est plus court qu'il ne pourrait                                                                                         |
| `side`          | Le côté que brûle un mur, `'left'` ou `'right'`, vu depuis son origine                                                                        |
| `spared`        | Ceux que le lanceur épargne, pour un sort qui le permet                                                                                       |

- Un mur entre le lanceur et le point arrête la zone de son côté.
- `magic.move(ctx, id, spell, to)` déplace ce qui peut l'être, pour l'action que cela prend : `combat.too-far`, ou `combat.no-area` quand il ne reste rien.
- `magic.dismiss(ctx, id, spell)` met fin au sort, et à ce qui est sur la carte.
- `magic.ready` et `magic.release` font comme ceux de `Magic` ; `release` reçoit le `at` et les `targets` de la carte.
- `magic.magic` est le `Magic` à l'intérieur, pour son pipeline, ou pour lancer un sort dans `combat.outside`, où il n'y a pas de carte.

Une zone finit avec sa durée ou avec la concentration. Ce qu'elle fait en attendant est dans le [guide de la carte](/fdw-dnd5/fr/guides/space/#les-zones-qui-durent).

Sans carte, `Magic` lance aussi ces sorts. Votre jeu dit alors qui est dedans avec `targets`, puis qui y entre avec `magic.affect(ctx, plan, targets)`, où `plan` est ce qu'a donné `magic.plan` ou l'incantation.

## Votre propre sort

Il fait ce qui est rempli : une attaque (`attack`) ou une sauvegarde (`save`), puis les dégâts (`damage`), les soins (`healing`), les points de vie temporaires (`temporary`) et l'effet (`effect`) sur qui est affecté.

```ts
const frostLance: Spell = {
  id: 'frost-lance',
  level: 2,
  school: 'evocation',
  classes: ['wizard'],
  range: 90,
  components: { verbal: true, somatic: true },
  attack: 'ranged',
  damage: [{ dice: '3d8', more: '1d8', type: 'cold' }],
  duration: { turn: 'start' },
  effect: { modifiers: { speed: -10 } },
};
const magic = new Magic(combat, { ...SPELLS, 'frost-lance': frostLance });
```

- `more` s'ajoute pour chaque niveau de l'emplacement au-dessus de celui du sort, ou à chaque palier d'un sort mineur. `targets.more` fait de même pour le nombre de cibles.
- `duration` est un temps, ou le début ou la fin du prochain tour du lanceur.
- `prone` fait tomber qui est affecté.
- `lasting` garde la zone (`area`) sur la carte : `on`, quand le sort agit (`appear`, `enter`, `start`, `end`), combien de fois avec `limit`, le terrain (`terrain`), la lumière (`light`) ou l'obscurité (`dark`) qu'elle fait, ce qu'une créature a dedans (`inside`), et ce qu'il faut pour la déplacer (`moves`).
- `save.repeat` laisse la cible réessayer à chacun de ses tours.
- `trigger`, avec `time: 'reaction'`, dit quand le sort est proposé : `{ on: 'hit' }` (touché), `'hurt'` (blessé) ou `'casting'` (quelqu'un lance un sort). Sans lui, votre jeu le lance au bon moment.
- `counters` fait échouer l'incantation à laquelle il réagit ; `dispels` met fin aux sorts sur sa cible.
- `definition` fait agir l'effet sur les jets, comme toute [définition](/fdw-dnd5/fr/guides/combat/#les-effets). `endsOn: ['targeted']` y met fin à la prochaine attaque contre son porteur.

Un middleware posé sur `magic.pipeline` agit sur chaque incantation, qui est dans `pending.casting`. Les étapes sont dans `castOrder` : `check`, `act`, `react`, `expend`, `resolve`. S'il arrête la chaîne avant `expend`, l'emplacement n'est pas dépensé.

## Les sorts

`SPELLS` a Bénédiction, Contresort, Soin des blessures, Ténèbres, Lumière du jour, Détection de la magie, Dissipation de la magie, Décharge occulte, Simulacre de vie, Trait de feu, Boule de feu, Nappe de brouillard, Graisse, Éclair traçant, Mot de guérison, Représailles infernales, Immobilisation de personne, Invisibilité, Projectile magique, Rayon de lune, Flamme sacrée, Bouclier, Bouclier de la foi, Esprits gardiens et Mur de feu, avec `SPELL_NAMES` en anglais et en français.

Pas encore là : les autres sorts du SRD, dont certains viennent d'un lignage ; un mur en anneau ; le nombre de sorts que prépare chaque classe.
