# `@fdw-dnd5/equipment`

Statut : implémenté le 29 décembre 2026 (lot 2), complété le même jour (lot 5, étape 1), puis le 30 décembre 2026 (lot 8, étape 1) par l'inventaire.

Les armes et les armures : la classe d'armure, le jet d'attaque et les dégâts à lancer, d'après une créature de [`character`](character.md).

**Hors périmètre** : lancer et appliquer les dégâts, la portée, les munitions, les mains occupées (`combat`) ; ce que fait un objet quand on l'utilise ([`srd`](srd.md), `gear`) ; les objets magiques (lot 13) ; un catalogue ([`srd`](srd.md)).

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

const ARMOR_MINUTES; // mettre et retirer, par catégorie
function changeMinutes(from, to): number;
function armorBurden(creature, gear): 0 | 10; // la force qui manque
```

L'inventaire :

```ts
interface Item {
  id: string;
  category: ItemCategory;
  cost: number; // en pièces de cuivre
  weight: number; // en livres
  bundle?: number; // le prix et le poids sont ceux du lot
  holds?: { pounds?; only?; cubicFeet?; pints? };
  contents?: Record<string, number>; // un paquetage
  valuable?: boolean;
  usableAs?: string;
  crafting?: { tools: string[]; days?: number };
}
interface Stack {
  key: string;
  item: string;
  count: number;
  in: string | null;
}
interface Inventory {
  purse: Purse;
  stacks: Stack[];
}

(createPurse, pay, addCoins, toCoins, purseValue, purseWeight);
(priceOf, saleValue, weightOf, barding);
(createInventory, addItem, removeItem, moveItem, transfer, unpack);
(roomFor, stacksIn, countOf, stackWeight, inventoryWeight, inventoryLoad);
(buy, sell, ammunitionOf, settleAmmunition);
(carryingCapacity, loadOf, loadedSpeed, teamCapacity);
(craftingOf, craft);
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
- **L'inventaire est à part de `Gear`** : l'un dit ce que l'on possède, l'autre ce que l'on porte et tient en combat. Les identifiants sont les mêmes.
- **L'inventaire est ici, pas dans `fdw-tgk`** : les pièces, les livres, les lots et la charge sont ceux de D&D. Ce qui resterait de général (des piles dans des contenants) est trop peu pour un package.
- **Il ne contient que des identifiants.** Le catalogue est donné à chaque fonction, comme à `resolveBuild` : une sauvegarde reste petite, et un objet magique est une entrée de plus.
- **Tous les montants sont en pièces de cuivre**, donc entiers. Un lot garde son prix entier : une bille de fronde vaut un cinquième de pièce.
- **Une pile a une clé**, car deux sacs à dos n'ont pas le même contenu. Les contenants ne s'empilent jamais.
- **Le volume n'est pas vérifié** : le SRD donne celui des contenants, mais d'aucun objet. Un contenant pour un liquide ne prend pas d'objet.
- **Une erreur, pas un refus** : hors d'un pipeline, comme pour `effects`. `roomFor`, `purseValue` et `craftingOf` répondent avant.
- **Les munitions se comptent par objet**, et non plus par arme : deux arcs partagent leurs flèches. Une arme qui ne nomme pas sa munition garde son propre compte.
- **`overloaded` est dit par le jeu**, comme `underwater` : un combat ne connaît pas l'inventaire.
