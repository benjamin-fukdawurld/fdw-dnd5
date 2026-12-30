---
title: Le contenu du SRD
description: Des armes, des armures et des boucliers prêts à l'emploi, avec @fdw-dnd5/srd.
sidebar:
  order: 8
---

`@fdw-dnd5/srd` contient le contenu du System Reference Document 5.2.1, en objets simples pour les autres packages. Les règles n'en dépendent pas : votre jeu peut s'en passer, ou ajouter le sien à côté.

Chaque domaine a son point d'entrée : un jeu ne charge que ce qu'il utilise.

| Point d'entrée          | Contenu                                               |
| ----------------------- | ----------------------------------------------------- |
| `@fdw-dnd5/srd/weapons` | `WEAPONS`, les 38 armes, et `WEAPON_NAMES`            |
| `@fdw-dnd5/srd/armors`  | `ARMORS`, les 12 armures, `SHIELDS`, et `ARMOR_NAMES` |
| `@fdw-dnd5/srd`         | `ATTRIBUTION`, le texte que la licence demande        |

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

Le prix et le poids n'y sont pas encore, ni la force exigée par une armure lourde.

## La licence

Le contenu est sous [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/legalcode) : un jeu qui l'utilise doit afficher `ATTRIBUTION`.
