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

La distance d'une cible est celle de la carte, ou 5 pieds sans carte : donnez-la alors. Pour une zone, votre jeu dit qui est dedans : [`creaturesIn`](/fdw-dnd5/fr/guides/space/#les-zones-deffet) les trouve. Des projectiles ou des rayons plus nombreux que les cibles se répartissent entre elles, à tour de rôle.

Le résultat donne le niveau (`level`) auquel le sort est lancé, sa `difficulty`, et ce qu'il a fait à chaque cible : `affected`, et le `test`, les `damage` ou le `healing`.

Un emplacement plus haut renforce le sort tout seul. Le niveau du lanceur fait de même pour un sort mineur.

### Les refus

| Code                                                              | Raison                                                        |
| ----------------------------------------------------------------- | ------------------------------------------------------------- |
| `combat.not-prepared`                                             | Il ne fait pas partie de ses sorts                            |
| `combat.no-slot`                                                  | Plus d'emplacement assez haut                                 |
| `combat.slot-used`                                                | Un emplacement a déjà servi à lancer un sort à ce tour        |
| `combat.armored`                                                  | Dans une armure qu'il ne maîtrise pas                         |
| `combat.no-component`                                             | `verbal`, `somatic` (pas de main libre) ou `material`         |
| `combat.too-long`                                                 | Un rituel, ou une incantation d'une minute ou plus, en combat |
| `combat.too-many-targets`                                         | Plus que le sort n'en prend à ce niveau                       |
| `combat.out-of-range`, `.covered`, `.unseen`, `.charmed`, `.dead` | La cible                                                      |

Une créature que le sort ne peut pas affecter n'est pas un refus : l'emplacement est dépensé, et rien ne lui arrive. Savoir si une cible est consentante revient à votre jeu.

## La concentration

C'est un effet sur le lanceur. Elle finit :

- quand il commence à lancer un autre sort qui en demande une ;
- après une sauvegarde de constitution ratée, que tous les dégâts demandent ;
- quand il est neutralisé ou meurt ;
- quand il le veut : `magic.dismiss(ctx, id, spell)`, qui met aussi fin à un sort sans concentration ;
- quand le sort n'a plus aucune cible.

Ce que le sort a fait finit avec elle. Pour autre chose qu'un sort, `concentrate(combat, ctx, id, { on: 'my-feature' })` fait de même : posez ses effets avec `heldBy: id`. Ces fonctions sont dans `@fdw-dnd5/combat`, avec `concentrationOf(combatant)`. La sauvegarde a pour `purpose` `'concentration'`, pour une capacité qui l'aide.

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
- `definition` fait agir l'effet sur les jets, comme toute [définition](/fdw-dnd5/fr/guides/combat/#les-effets). `endsOn: ['targeted']` y met fin à la prochaine attaque contre son porteur.

Un middleware posé sur `magic.pipeline` agit sur chaque incantation, qui est dans `pending.casting`. Les étapes sont dans `castOrder` : `check`, `act`, `expend`, `resolve`. S'il arrête la chaîne avant `expend`, l'emplacement n'est pas dépensé.

## Les sorts

`SPELLS` a Bénédiction, Soin des blessures, Ténèbres, Lumière du jour, Détection de la magie, Décharge occulte, Simulacre de vie, Trait de feu, Boule de feu, Nappe de brouillard, Graisse, Éclair traçant, Mot de guérison, Immobilisation de personne, Invisibilité, Projectile magique, Rayon de lune, Flamme sacrée, Bouclier de la foi, Esprits gardiens et Mur de feu, avec `SPELL_NAMES` en anglais et en français.

Pas encore là : Bouclier et Contresort, et les autres réactions à une incantation ; Dissipation de la magie ; un mur en anneau ; le choix des sorts à la création d'un personnage.
