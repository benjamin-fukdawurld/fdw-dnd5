---
title: La magie
description: Les emplacements de sort, l'incantation, les composantes et la concentration, avec @fdw-dnd5/magic.
sidebar:
  order: 13
---

`@fdw-dnd5/magic` lance des sorts dans un [combat](/fdw-dnd5/fr/guides/combat/), ou en dehors. Les sorts sont des données, que votre jeu fournit ; [`@fdw-dnd5/srd/spells`](#les-sorts) a ceux du SRD.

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

| Dans la demande | Ce qu'il dit                                                                                                                      | Par défaut                            |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `targets`       | Des identifiants, ou `{ id, distance, cover, unseen, situation, share }` ; `share`, sa part de ce que rend une Guérison de groupe | Le lanceur, pour un sort sur soi-même |
| `distance`      | Jusqu'au point d'origine d'une zone                                                                                               | Non vérifiée                          |
| `slot`          | L'emplacement à dépenser : `slotName(3)`, ou `slotName(3, { pact: true })`                                                        | Le plus bas qui suffit                |
| `ritual`        | Sans emplacement, 10 minutes de plus ; depuis le `book` aussi                                                                     | `false`                               |
| `free`          | Sans emplacement, avec une utilisation de ce qui donne le sort                                                                    | `false`                               |
| `materials`     | Le lanceur a les composantes elles-mêmes ; votre jeu retire celles qui sont consommées                                            | `false` : le focaliseur seulement     |
| `source`        | Quelle entrée de `spellcasting`                                                                                                   | La première qui a le sort             |
| `aimedAt`       | La clé d'une zone de la carte, à la place de `targets`, pour un sort qui dissipe                                                  | Aucune                                |
| `option`        | L'une des `options` du sort : un type de dégâts, un ordre, une caractéristique                                                    | La première                           |
| `weapon`        | L'identifiant de l'arme avec laquelle il est lancé, comme Coup assuré, ou sur laquelle, comme Arme magique                        | Aucune                                |
| `near`          | Qui est autour de la cible, pour un sort qui y éclate, sans carte                                                                 | Personne                              |
| `favored`       | Ceux que le lanceur épargne ou aide, pour un sort qui fait deux choses, comme Invocation de céleste                               | Personne                              |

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

Une cible avec `willing: true` ne résiste pas. Une créature que le sort ne peut pas affecter n'est pas un refus : l'emplacement est dépensé, et rien ne lui arrive. Savoir si une cible est consentante revient à votre jeu.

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

| Sort                    | Quand il est proposé                                                                                 |
| ----------------------- | ---------------------------------------------------------------------------------------------------- |
| Bouclier                | Une attaque touche, avec une arme ou un sort, ou un Projectile magique va le faire                   |
| Contresort              | Quelqu'un en vue, à 60 pieds au plus, lance un sort qui a des composantes                            |
| Représailles infernales | Quelqu'un en vue, à 60 pieds au plus, vient d'infliger des dégâts                                    |
| Chute de plume          | Quelqu'un, lui compris, va se blesser dans une [chute](/fdw-dnd5/fr/guides/combat/#sauter-et-tomber) |

Les châtiments, et la Frappe piégeuse, sont proposés de la même façon juste après un coup porté au tour du lanceur, pour son action bonus : un `choice` de l'emplacement. Leurs dégâts s'ajoutent à ceux de l'attaque.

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

## Réutiliser un sort

Certains sorts agissent à chaque tour tant qu'ils durent : l'Arme spirituelle frappe, l'Appel de la foudre lance un autre éclair, le Maléfice passe à une autre créature.

```ts
await magic.cast(ctx, 'mira', 'spiritual-weapon', { targets: ['orc'] });
// À son tour suivant, pour une action bonus, sans emplacement :
await magic.again(ctx, 'mira', 'spiritual-weapon', { targets: ['goblin'] });
```

Il reçoit les `targets`, la `distance` et l'`option` d'une incantation. Certains changent de cible (Télékinésie), d'autres finissent une fois utilisés ainsi, comme le dit `last`. `combat.no-follow-up` quand le sort est fini, ou quand il ne coûte rien et a déjà servi à ce tour. `MapMagic` a la même méthode, avec son `at`.

`magic.undo(ctx, id, spell, { target })` est pour qui le subit : il prend l'action d'arracher les lianes d'un Enchevêtrement, de secouer un dormeur ou de percer une illusion, sur soi ou sur quelqu'un à 5 pieds. Il rend le test ou la sauvegarde, ou `null` s'il n'en faut pas.

Hâte donne une action à part. `hasten`, de `@fdw-dnd5/srd/spells`, la joue une fois par tour :

```ts
await hasten(ctx, combat, 'mira', (inner) => combat.dash(inner, 'mira'));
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

| Dans la demande | Ce qu'il dit                                                                                                                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `targets`       | Des identifiants, ou `{ id, situation }` ; pas pour une zone                                                                                                                                     |
| `at`            | Où mène le Pas brumeux ou la Porte dimensionnelle, où la zone commence, ou ce que vise un cône, un cube ou une ligne partant du lanceur : un point de la grille, ou l'identifiant d'une créature |
| `also`          | Les autres points, pour un sort qui a plusieurs zones, comme Nuée de météores ou Tempête de feu                                                                                                  |
| `toward`        | Vers où va un mur ou un cube depuis là ; à l'opposé du lanceur par défaut                                                                                                                        |
| `length`        | Celle d'un mur, s'il est plus court qu'il ne pourrait                                                                                                                                            |
| `side`          | Pour un mur, le côté qu'il brûle, ou celui où il laisse ceux qu'il couperait : `'left'` ou `'right'` vu depuis son origine, `'inside'` ou `'outside'` d'un mur rond                              |
| `types`         | Les types de créatures sur qui il agit, ou qu'il tient dehors, pour les sorts qui le demandent, comme Interdiction                                                                               |
| `along`         | Qui passe aussi par la Porte dimensionnelle, depuis 5 pieds au plus                                                                                                                              |
| `aimedAt`       | La clé de la zone à dissiper, ou à briser comme Désintégration le fait d'un Mur de force                                                                                                         |
| `spared`        | Ceux que le lanceur épargne, pour un sort qui le permet                                                                                                                                          |
| `on`            | Qui porte l'objet d'où partent Lumière, Ténèbres ou Lumière du jour : la zone se déplace avec lui                                                                                                |

- Un mur entre le lanceur et le point arrête la zone de son côté.
- `magic.move(ctx, id, spell, to)` déplace ce qui peut l'être, pour l'action que cela prend : `combat.too-far`, ou `combat.no-area` quand il ne reste rien.
- `magic.dismiss(ctx, id, spell)` met fin au sort, et à ce qui est sur la carte.
- `magic.ready` et `magic.release` font comme ceux de `Magic` ; `release` reçoit le `at` et les `targets` de la carte.
- `magic.magic` est le `Magic` à l'intérieur, pour son pipeline, ou pour lancer un sort dans `combat.outside`, où il n'y a pas de carte.

Une zone finit avec sa durée ou avec la concentration. Ce qu'elle fait en attendant est dans le [guide de la carte](/fdw-dnd5/fr/guides/space/#les-zones-qui-durent).

Sans carte, `Magic` lance aussi ces sorts. Votre jeu dit alors qui est dedans avec `targets`, puis qui y entre avec `magic.affect(ctx, plan, targets)`, où `plan` est ce qu'a donné `magic.plan` ou l'incantation.

## Murs, protections et portes

Les sorts des niveaux 4 à 6 changent ce que permet la carte :

- **Un mur plein** (Mur de pierre, Mur de glace, Mur de force) arrête les déplacements, les lignes et les zones. Il monte jusqu'au plafond, et qui se trouve sur son passage va du côté (`side`) que vous dites. Ses points de vie et ses brèches reviennent à votre jeu, qui appelle alors `space.areas.end(ctx, key)`.
- **Globe d'invulnérabilité** arrête les sorts venus du dehors jusqu'à son niveau. La zone d'un sort y va encore, mais ne fait rien à qui est dedans.
- **Cercle magique, Sanctification et Interdiction** agissent sur les `types` que vous dites.
- **Brume mortelle** s'éloigne toute seule de son lanceur, au début de chacun de ses tours.
- **Porte dimensionnelle** n'a pas besoin de voir. Là où il n'y a pas la place, elle blesse.

```ts
await magic.cast(ctx, 'isha', 'wall-of-force', {
  at: { x: 6.5, y: 1 },
  toward: { x: 6.5, y: 5 },
});
await magic.cast(ctx, 'isha', 'dimension-door', {
  at: { x: 16, y: 1 },
  along: ['lysandre'],
});
```

Le [caveau scellé](/fdw-dnd5/fr/tutorials/sealed-vault/) les joue.

## Les sorts les plus puissants

Les sorts des niveaux 7 à 9 plient les règles elles-mêmes. Sur une carte :

- **Champ antimagie** suit son lanceur. Dedans, aucun sort n'agit, ancien ou nouveau : les effets d'un sort ne font rien, et ses zones n'y sont pas. Tout revient dehors, s'il reste du temps. Personne n'y lance de sort non plus : `combat.prevented`.
- **Cage de force** retient qui est dedans, et pousse dehors qui était à cheval sur son bord. Qui s'en téléporte fait d'abord une sauvegarde. `option` dit `'cage'`, ou `'box'`, qui ne laisse rien passer.
- **Boule de feu à retardement** explose quand elle finit, quelle qu'en soit la raison. `magic.dismiss` le fait tout de suite.
- **Symbole** attend. Quand quelqu'un le déclenche, appelez `magic.trigger(ctx, key)`, comme pour un Glyphe de protection.
- **Inversion de la gravité** fait tomber tout le monde vers le haut, jusqu'au plafond (`ceiling`) du champ de bataille, puis vers le bas quand elle finit.
- **Mur prismatique** fait à qui le traverse ce que dit chacune de ses couches. `magic.peel(ctx, key)` détruit la suivante, et rend son nom.
- **Tsunami et Tempête vengeresse** changent tout seuls à chaque tour de leur lanceur.

Partout :

- **Arrêt du temps** donne à son lanceur 2 à 5 tours de plus à la suite. Ils finissent quand il fait quelque chose à quelqu'un d'autre.
- **Mot de pouvoir mortel** et **Parole divine** regardent les points de vie, et tuent sans demander de sauvegarde pour cela.
- **Résurrection** pèse sur qui revient, un peu moins après chaque repos long.

### Souhait

`wish`, de `@fdw-dnd5/srd/spells`, reproduit un sort de niveau 8 ou moins. Il agit aussitôt, sans ses composantes :

```ts
import { wish, wishToll } from '@fdw-dnd5/srd/spells';

await wish(ctx, magic, 'isha', 'heal', { request: { targets: ['bo'] } });
```

Pour un autre souhait, lancez `wish` avec l'une de ses `options`. Le lanceur est alors éprouvé : chaque sort qu'il lance le blesse jusqu'à son prochain repos long. `wishToll(roller)` dit pendant combien de jours sa force tombe à 3, et s'il ne pourra plus jamais faire de souhait. L'appliquer revient à votre jeu, comme tout souhait qu'aucune option ne décrit.

`magic.produce(ctx, id, spell, request)` fait de même sans souhait : un sort agit sans action, sans emplacement et sans composante, pour un objet magique ou un piège.

### Téléportation

Lancez `teleport`, puis demandez où il mène :

```ts
const run = await teleportAway(ctx, combat, ['isha', 'bo'], 'viewed-once');
if (run.status === 'success') run.value.where; // 'on-target', 'off-target'…
```

Chaque accident blesse tout le monde, puis les dés sont relancés. Votre jeu déplace les voyageurs.

Les [tours volés](/fdw-dnd5/fr/tutorials/stolen-turns/) en jouent quelques-uns.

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

- `options` en change une partie selon ce que choisit le lanceur, et `from` selon le niveau de l'emplacement, ou celui du lanceur pour un sort mineur.
- `again` est ce que fait [`magic.again`](#réutiliser-un-sort), avec son coût (`cost`) ; `undone`, qui peut mettre fin à l'effet, et avec quel test.
- `then` vient ensuite, sur ceux qu'il a affectés ou sur qui est autour (`around`) de la cible.
- `more` s'ajoute pour chaque niveau de l'emplacement au-dessus de celui du sort, ou à chaque palier d'un sort mineur. `targets.more` fait de même pour le nombre de cibles.
- `duration` est un temps, `'dispelled'` (jusqu'à sa dissipation), ou le début ou la fin du prochain tour du lanceur, ou de la cible avec `of: 'target'`.
- `slays` tue qui n'a plus de points de vie, et `withers` baisse le maximum de points de vie d'autant que les dégâts, jusqu'à la fin d'un repos long ; `bolsters` le monte.
- `onCaster` est ce que le lanceur a en attendant ; `resisted`, ce qui touche qui réussit sa sauvegarde ; `undispellable`, pour ce que rien ne dissipe, ou seulement une incantation du niveau donné.
- `kills` tue qui est affecté, `restores` partage des points de vie entre les cibles, et `raises` laisse qui est à terre se relever avec sa réaction.
- `facing` dit ce qu'il fait à chaque cible, selon ce qu'elle est ou selon un jet ; `favors`, ce qu'il fait à ceux que le lanceur favorise (`favored`).
- `effect.as` donne à l'effet un nom à lui, pour un sort qui en laisse plusieurs ; `definitions` dit ce que fait chacun.
- `area.count` permet plusieurs zones, `joined` les garde côte à côte, et `centered` place un cube tout autour de son point.
- `prone` fait tomber qui est affecté, `push` le repousse, `disarms` et `distracts` lui font perdre ses armes ou sa concentration.
- `cures`, `lifts`, `stabilizes` et `revives` défont les conditions, les malédictions et la mort ; `ends` et `refreshes`, d'autres effets par leur nom et l'épuisement.
- `targets.object` est pour un sort lancé sur une chose ou un lieu : aucune cible n'est demandée.
- `lasting` garde la zone (`area`) sur la carte : `on`, quand le sort agit (`appear`, `enter`, `step`, `start`, `end`), combien de fois avec `limit`, le terrain (`terrain`), la lumière (`light`) ou l'obscurité (`dark`) qu'elle fait, ce qu'une créature a dedans (`inside`), et ce qu'il faut pour la déplacer (`moves`). `worth` la fait disparaître après autant de dégâts, et `typed` demande les `types`.
- `lasting` a aussi ce que font les sorts les plus puissants : `rounds` pour ce qui change à chaque tour du lanceur, `bursts` pour ce qui arrive à la fin, `waits` pour ce que votre jeu déclenche, `layers` (les couches), `near` (tout près), `upward` (vers le haut), et `closed` avec `escape` pour une cage.
- `save.repeat` laisse la cible réessayer à chacun de ses tours.
- `trigger`, avec `time: 'reaction'`, dit quand le sort est proposé : `{ on: 'hit' }` (touché), `'hurt'` (blessé), `'casting'` (quelqu'un lance un sort), `'fall'` (quelqu'un tombe), ou `'strike'` pour une action bonus après un coup porté. Sans lui, votre jeu le lance au bon moment.
- `counters` fait échouer l'incantation à laquelle il réagit ; `dispels` met fin aux sorts sur sa cible.
- `definition` fait agir l'effet sur les jets, comme toute [définition](/fdw-dnd5/fr/guides/combat/#les-effets). `endsOn: ['targeted']` y met fin à la prochaine attaque contre son porteur.

Un middleware posé sur `magic.pipeline` agit sur chaque incantation, qui est dans `pending.casting`. Les étapes sont dans `castOrder` : `check`, `act`, `react`, `expend`, `resolve`. S'il arrête la chaîne avant `expend`, l'emplacement n'est pas dépensé.

## Les sorts

`SPELLS` a tous les sorts mineurs et tous les sorts du SRD, du niveau 1 au niveau 9, avec `SPELL_NAMES` en anglais et en français. Un sort fait tout seul ce que les règles savent compter : les jets, les dégâts, les conditions, les zones, la lumière, les vitesses.

Pour le reste, `SPELL_TEXTS` a le texte du SRD, en anglais :

```ts
import { SPELL_TEXTS } from '@fdw-dnd5/srd/spell-texts';

SPELL_TEXTS['silent-image']; // 'You create the image of an object, …'
```

- **Certains sorts ne font rien tout seuls** : Prestidigitation, Identification, Augure, Message à distance… Les lancer prend leur action, leur emplacement et leurs composantes, et commence leur concentration. Votre jeu joue le texte.
- **D'autres en laissent une partie** : où va une créature qui fuit, ce que dit une Suggestion, quand se déclenche un Glyphe de protection. `magic.trigger` joue alors le glyphe.
- Un sort sans texte est entièrement fait par les règles.

Ceux qui font apparaître une créature, comme Appel de familier, Animation des morts, Convocation de dragon ou Simulacre, attendent les blocs de statistiques des monstres : d'ici là, votre jeu ajoute la créature. Métamorphose, Formes animales, Changement de forme et Métamorphose suprême laissent aussi à votre jeu la forme, et les points de vie temporaires qui vont avec.

Pas encore là : le nombre de sorts que prépare chaque classe.
