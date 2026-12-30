# `@fdw-dnd5/equipment`

Statut : implémenté le 29 décembre 2026 (lot 2), complété le même jour (lot 5, étape 1).

Les armes et les armures : la classe d'armure, le jet d'attaque et les dégâts à lancer, d'après une créature de [`character`](character.md).

**Hors périmètre** : lancer et appliquer les dégâts, la portée, les munitions, les mains occupées (`combat`) ; le poids, l'argent, l'inventaire ; la force exigée par une armure lourde, qui agit sur la vitesse ; un catalogue d'armes et d'armures ([`srd`](srd.md)).

## L'API

```ts
interface Gear {
  armor: Armor | null;
  shield: Shield | null;
  weapons: Weapon[];
  training: {
    armor: (ArmorCategory | 'shield')[];
    weapons: string[];
    masteries?: string[]; // les armes dont la botte sert
  };
  unarmored: { base: number; abilities: Ability[] }; // 10 et la dextérité
}

interface WeaponAttack extends SheetTest {
  weapon: Weapon;
}

interface WeaponDamage {
  dice: Dice;
  type: DamageType;
  bonuses: Bonus[];
}

function createGear(gear?: Partial<Gear>): Gear;
function armorClass(creature, gear): { total: number; parts: Bonus[] };
function weaponAbility(creature, weapon): Ability;
function weaponAttack(creature, gear, weapon, situation?): WeaponAttack;
function weaponDamage(
  creature,
  weapon,
  { ability, twoHands, extra }?,
): WeaponDamage;
function weaponMastery(gear, weapon): Mastery | null;

const UNARMED_STRIKE: Weapon;
function improvisedWeapon(id, damageType, more?): Weapon;

function gearEffect(creature: string, gear): MiddlewareConfig;
function gearSource(creature: string): string;
```

## Les décisions

- **L'équipement est à côté de la créature**, pas dans sa fiche : une créature en change, et un monstre peut n'en avoir aucun.
- **La classe d'armure dit de quoi elle est faite**, comme un test dit ses bonus.
- **`unarmored` couvre les défenses sans armure** : 10 + Dex + Con pour un barbare, 13 + Dex pour Armure du mage.
- **Les dégâts ne sont pas lancés.** Un critique double les dés, un effet en ajoute : `combat` s'en charge.
- **L'armure gêne par un middleware** posé sur le pipeline de `core`. `gearEffect` retient l'armure donnée : au changement d'armure, retirer l'effet par `gearSource`, puis poser le nouveau.
- **Un bouclier non maîtrisé ne compte pas** dans la classe d'armure. C'est la règle de 2024 ; celle de 2014 le compte, mais donne un désavantage comme une armure non maîtrisée.
- **Une arme lancée reste une arme de corps à corps** (`ranged: false`) : la hachette se lance avec la force. La fléchette, elle, est `ranged` et `finesse`.
- **`natural` est une propriété à nous** : une morsure ou des griffes n'occupent pas de main ([`combat`](combat.md)).
- **`mounted` est aussi une propriété à nous** : la lance d'arçon ne prend qu'une main sur une monture. `combat` sait qui chevauche.
- **Une arme sans dé** (la sarbacane) se note `1`, un montant fixe de `@fdw-tgk/dice`. Il n'ajoute pas la caractéristique, selon le SRD, sauf à mains nues, dont la règle le dit.
- **L'attaque à mains nues est une arme**, d'une catégorie à elle (`unarmed`) que tout le monde maîtrise. Un moine la remplace dans son équipement par une arme du même identifiant.
- **`improvised` est aussi une catégorie** : personne ne la maîtrise, sauf un don qui l'ajoute à `training.weapons`.
- **`heavy` se règle ici**, car il ne dépend que de la créature et de l'arme. `light`, `loading` et les bottes dépendent du tour : `combat` s'en charge.
