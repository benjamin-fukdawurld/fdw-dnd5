---
title: Le contenu du SRD
description: Des armes, des armures, des espèces, des historiques, des classes et des dons prêts à l'emploi, avec @fdw-dnd5/srd.
sidebar:
  order: 9
---

`@fdw-dnd5/srd` contient le contenu du System Reference Document 5.2.1, en objets simples pour les autres packages. Les règles n'en dépendent pas : votre jeu peut s'en passer, ou ajouter le sien à côté.

Chaque domaine a son point d'entrée : un jeu ne charge que ce qu'il utilise.

| Point d'entrée              | Contenu                                                                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `@fdw-dnd5/srd/weapons`     | `WEAPONS`, les 38 armes, et `WEAPON_NAMES`                                                                                                 |
| `@fdw-dnd5/srd/armors`      | `ARMORS`, les 12 armures, `SHIELDS`, et `ARMOR_NAMES`                                                                                      |
| `@fdw-dnd5/srd/catalog`     | `CATALOG`, les six suivants réunis, pour [créer un personnage](/fdw-dnd5/fr/guides/creation/)                                              |
| `@fdw-dnd5/srd/species`     | `SPECIES`, les 9 espèces, `SPECIES_NAMES` et `TRAIT_NAMES`                                                                                 |
| `@fdw-dnd5/srd/backgrounds` | `BACKGROUNDS`, les 4 historiques, et `BACKGROUND_NAMES`                                                                                    |
| `@fdw-dnd5/srd/classes`     | `CLASSES`, les 12 classes, et `CLASS_NAMES`                                                                                                |
| `@fdw-dnd5/srd/feats`       | `FEATS`, les 17 dons, et `FEAT_NAMES`                                                                                                      |
| `@fdw-dnd5/srd/traits`      | `TRAITS`, ce que font en combat les [traits et les dons](/fdw-dnd5/fr/guides/traits/)                                                      |
| `@fdw-dnd5/srd/tools`       | `TOOLS`, les 37 outils et la difficulté de leurs usages, `toolsOf(category)`, `TOOL_NAMES`, et `TOOL_USE_NAMES`                            |
| `@fdw-dnd5/srd/items`       | `ITEMS`, tout ce que l'on peut posséder, avec son prix et son poids, pour un [inventaire](/fdw-dnd5/fr/guides/inventory/), et `ITEM_NAMES` |
| `@fdw-dnd5/srd/gear`        | Ce que fait le [matériel](/fdw-dnd5/fr/guides/gear/) : potions, fioles, filets, cordes, pièges, et les `LIGHTS`                            |
| `@fdw-dnd5/srd/poisons`     | `POISONS`, les 15 poisons avec le prix d'une dose, et `POISON_NAMES`                                                                       |
| `@fdw-dnd5/srd/contagions`  | `CONTAGIONS`, les 3 maladies magiques, et `CONTAGION_NAMES`                                                                                |
| `@fdw-dnd5/srd/spells`      | `SPELLS`, les [sorts](/fdw-dnd5/fr/guides/magic/#les-sorts) jusqu'au niveau 3, et `SPELL_NAMES`                                            |
| `@fdw-dnd5/srd/spell-texts` | `SPELL_TEXTS`, le texte des sorts que votre jeu joue ou termine, en anglais                                                                |
| `@fdw-dnd5/srd/spills`      | `SPILLS`, les chausse-trapes, les billes et l'huile [sur une carte](/fdw-dnd5/fr/guides/gear/#sur-une-carte)                               |
| `@fdw-dnd5/srd/mounts`      | `MOUNTS`, `LAND_VEHICLES`, `SHIPS`, et `MOUNT_NAMES`                                                                                       |
| `@fdw-dnd5/srd/languages`   | `STANDARD_LANGUAGES`, `RARE_LANGUAGES`, et `LANGUAGE_NAMES`                                                                                |
| `@fdw-dnd5/srd`             | `ATTRIBUTION`, le texte que la licence demande                                                                                             |

```ts
import { ARMORS, SHIELDS } from '@fdw-dnd5/srd/armors';
import { WEAPONS, WEAPON_NAMES } from '@fdw-dnd5/srd/weapons';

const gear = createGear({
  armor: ARMORS['chain-mail'],
  shield: SHIELDS.shield,
  weapons: [WEAPONS.longsword, { ...WEAPONS.dagger, bonus: 1 }],
  training: { armor: ['heavy', 'shield'], weapons: ['simple', 'martial'] },
});

WEAPON_NAMES.longsword.fr; // 'Épée longue'
```

Les identifiants sont en anglais, dans le type `WeaponId` ou `ArmorId`. Les noms sont en anglais et en français ; les noms français sont les nôtres.

N'y sont pas encore :

- les prix d'une auberge et d'un service ;
- les capacités des classes, sauf les dons, le style de combat et le nom de leur magie ;
- les sorts des niveaux 4 à 9, sauf le Mur de feu.

## La licence

Le contenu est sous [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/legalcode) : un jeu qui l'utilise doit afficher `ATTRIBUTION`.
