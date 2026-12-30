# `@fdw-dnd5/srd`

Statut : commencé le 29 décembre 2026 (lot 5, étape 2) par les armes, les armures et les boucliers.

Le contenu du SRD 5.2.1, en données simples pour les packages de règles.

**Hors périmètre** : les règles elles-mêmes, le contenu des livres hors du SRD, le prix, le poids et la force exigée par une armure lourde (lot 8), les munitions comme objets (lot 8).

## L'API

```ts
// @fdw-dnd5/srd/weapons
const WEAPONS: { club: Weapon; … }; // les 38 armes
const WEAPON_NAMES: Record<WeaponId, { en: string; fr: string }>;

// @fdw-dnd5/srd/armors
const ARMORS: { 'leather-armor': Armor; … }; // les 12 armures
const SHIELDS: { shield: Shield };
const ARMOR_NAMES: Record<ArmorId | ShieldId, { en: string; fr: string }>;

// @fdw-dnd5/srd
const ATTRIBUTION: string;
```

## Les décisions

- **Une entrée par domaine**, et rien d'autre que l'attribution à la racine : un jeu ne charge pas tous les monstres pour une épée.
- **Aucun package de règles n'en dépend.** Seuls la documentation et les jeux l'importent.
- **Les noms sont à côté des objets**, pas dedans : `Weapon` reste ce dont les règles ont besoin, et le nom n'entre pas dans l'état d'un combat.
- **Les identifiants sont ceux du SRD** en anglais, en minuscules et avec des tirets. Ils servent aussi à `training.weapons` et `training.masteries`.
- **Les noms français sont les nôtres** : le SRD français n'est pas dans la copie locale.
- **L'attribution est exportée**, car la licence demande au jeu de la montrer. Elle est aussi dans le `README.md`.
- **Les données viennent de la copie locale** du SRD, converties une fois par un script jetable. Les tests vérifient le nombre par catégorie et la cohérence de chaque objet.
