---
title: The content of the SRD
description: Weapons, armors, species, backgrounds, classes and feats ready to use, with @fdw-dnd5/srd.
sidebar:
  order: 9
---

`@fdw-dnd5/srd` holds the content of the System Reference Document 5.2.1, as plain objects for the other packages. The rules do not depend on it: your game may do without, or add its own content beside.

Each domain has its own entry point, so that a game only loads what it uses.

| Entry point                 | Content                                                                                                                     |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `@fdw-dnd5/srd/weapons`     | `WEAPONS`, the 38 weapons, and `WEAPON_NAMES`                                                                               |
| `@fdw-dnd5/srd/armors`      | `ARMORS`, the 12 armors, `SHIELDS`, and `ARMOR_NAMES`                                                                       |
| `@fdw-dnd5/srd/catalog`     | `CATALOG`, all of the six below, to [create a character](/fdw-dnd5/guides/creation/)                                        |
| `@fdw-dnd5/srd/species`     | `SPECIES`, the 9 species, `SPECIES_NAMES` and `TRAIT_NAMES`                                                                 |
| `@fdw-dnd5/srd/backgrounds` | `BACKGROUNDS`, the 4 backgrounds, and `BACKGROUND_NAMES`                                                                    |
| `@fdw-dnd5/srd/classes`     | `CLASSES`, the 12 classes, and `CLASS_NAMES`                                                                                |
| `@fdw-dnd5/srd/feats`       | `FEATS`, the 17 feats, and `FEAT_NAMES`                                                                                     |
| `@fdw-dnd5/srd/traits`      | `TRAITS`, what the [traits and the feats](/fdw-dnd5/guides/traits/) do in a fight                                           |
| `@fdw-dnd5/srd/tools`       | `TOOLS`, the 37 tools with the difficulty of their uses, `toolsOf(category)`, `TOOL_NAMES`, and `TOOL_USE_NAMES`            |
| `@fdw-dnd5/srd/items`       | `ITEMS`, all that one can own, with its price and weight, for an [inventory](/fdw-dnd5/guides/inventory/), and `ITEM_NAMES` |
| `@fdw-dnd5/srd/gear`        | What the [adventuring gear](/fdw-dnd5/guides/gear/) does: potions, flasks, nets, ropes, traps, and the `LIGHTS`             |
| `@fdw-dnd5/srd/poisons`     | `POISONS`, the 15 poisons with the price of a dose, and `POISON_NAMES`                                                      |
| `@fdw-dnd5/srd/contagions`  | `CONTAGIONS`, the 3 magical contagions, and `CONTAGION_NAMES`                                                               |
| `@fdw-dnd5/srd/spells`      | `SPELLS`, the [spells](/fdw-dnd5/guides/magic/#the-spells) up to level 3, and `SPELL_NAMES`                                 |
| `@fdw-dnd5/srd/spell-texts` | `SPELL_TEXTS`, the words of the spells that your game plays or finishes, in English                                         |
| `@fdw-dnd5/srd/spills`      | `SPILLS`, the caltrops, the ball bearings and the oil [on a map](/fdw-dnd5/guides/gear/#on-a-map)                           |
| `@fdw-dnd5/srd/mounts`      | `MOUNTS`, `LAND_VEHICLES`, `SHIPS`, and `MOUNT_NAMES`                                                                       |
| `@fdw-dnd5/srd/languages`   | `STANDARD_LANGUAGES`, `RARE_LANGUAGES`, and `LANGUAGE_NAMES`                                                                |
| `@fdw-dnd5/srd`             | `ATTRIBUTION`, the text that the license asks for                                                                           |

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

The ids are in English, in the type `WeaponId` or `ArmorId`. The names are in English and in French; the French ones are ours.

Not there yet:

- the prices of an inn and of a service;
- the features of the classes, except the feats, the fighting style and the names of their magic;
- the spells of levels 4 to 9, except Wall of Fire.

## The license

The content is under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/legalcode): a game that uses it must show `ATTRIBUTION`.
