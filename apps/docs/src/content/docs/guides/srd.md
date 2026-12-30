---
title: The content of the SRD
description: Weapons, armors and shields ready to use, with @fdw-dnd5/srd.
sidebar:
  order: 9
---

`@fdw-dnd5/srd` holds the content of the System Reference Document 5.2.1, as plain objects for the other packages. The rules do not depend on it: your game may do without, or add its own content beside.

Each domain has its own entry point, so that a game only loads what it uses.

| Entry point             | Content                                               |
| ----------------------- | ----------------------------------------------------- |
| `@fdw-dnd5/srd/weapons` | `WEAPONS`, the 38 weapons, and `WEAPON_NAMES`         |
| `@fdw-dnd5/srd/armors`  | `ARMORS`, the 12 armors, `SHIELDS`, and `ARMOR_NAMES` |
| `@fdw-dnd5/srd`         | `ATTRIBUTION`, the text that the license asks for     |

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

The cost and the weight are not there yet, nor the strength that a heavy armor asks for.

## The license

The content is under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/legalcode): a game that uses it must show `ATTRIBUTION`.
