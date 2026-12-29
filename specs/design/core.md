# `@fdw-dnd5/core`

Statut : implémenté le 29 décembre 2026 (lot 1).

Ce que tous les domaines partagent : les six caractéristiques, le bonus de maîtrise et le **test de d20**, dont l'attaque, le jet de sauvegarde et le test de caractéristique sont trois formes.

**Hors périmètre** : les compétences et la fiche (`character`), les armes et la CA (`equipment`), les dégâts, les points de vie courants, les conditions et la portée (`combat`). Ces domaines calculent les bonus et posent les effets ; `core` lance et tranche.

Les règles communes à 2014 et 2024 suffisent ici. Ce qui diffère (la surprise, l'épuisement) est un effet, donc hors de `core`.

## La place des dés

Dans [`@fdw-tgk/dice`](https://github.com/benjamin-fukdawurld/fdw-tgk/blob/main/specs/design/dice.md), car ils servent à tout jeu de règles. `core` reçoit un `Roller` et ne connaît aucun hasard. L'ancien dépôt `dice` n'est pas repris ; le design des dés dit pourquoi.

## L'API

```ts
const ABILITIES; // 'strength', 'dexterity'…
type Ability;
type AbilityScores = Record<Ability, number>;
function abilityModifier(score: number): number; // 1 à 30
function proficiencyBonus(level: number): number; // 1 à 30

interface D20Test {
  kind: 'check' | 'save' | 'attack';
  creature: string; // l'identifiant de qui lance
  ability: Ability;
  difficulty: number | null; // DD ou CA ; null : rien à battre (initiative)
  advantage: string[]; // les sources
  disadvantage: string[];
  bonuses: { label: string; value: number }[];
  automatic: 'success' | 'failure' | null;
  criticalFrom: number; // 20 par défaut
  rolls: number[]; // les d20 lancés
  result: D20Result | null;
}

interface D20Result {
  success: boolean | null; // null sans difficulté
  critical: boolean;
  natural: number | null; // null si rien n'est lancé
  total: number | null;
}

function createD20Test(request: D20Request): D20Test;
function rollMode(test): 'normal' | 'advantage' | 'disadvantage';
function resolveD20(test: D20Test): D20Result;

const d20Order: { roll: Order; resolve: Order };
const D20_RULES: string; // la source des deux étapes
function d20Pipeline<C extends D20Test, R extends Refusal>(
  roller: Roller,
): Pipeline<C, R>;
```

## Les décisions

- **Un seul pipeline pour les trois formes.** Bénédiction ou l'avantage agissent sur l'une comme sur les autres ; un effet limité à une forme lit `kind`.
- **Deux étapes, `roll` et `resolve`.** Un effet se place avant `roll` (avantage, bonus), entre les deux (relance, Bouclier, Résistance légendaire) ou après `resolve` (réagir au résultat).
- **Le test garde les sources, pas un booléen.** Avantage et désavantage s'annulent quel que soit leur nombre, et l'interface peut dire d'où ils viennent.
- **L'avantage se pose avant `roll`.** Après, il ne lance pas de second d20.
- **Le résultat se calcule d'un bloc**, par `resolveD20`, une fonction pure. Un effet l'appelle avant `resolve` pour savoir s'il vaut la peine de réagir.
- **Le 1 et le 20 naturels ne décident que d'une attaque**, pas d'une sauvegarde ni d'un test de caractéristique.
- **Une plage critique élargie n'est pas une réussite automatique** : un 19 doit encore toucher. Seul le 20 touche toujours.
- **Un résultat automatique** ne lance rien s'il est posé avant `roll`. Posé après, il l'emporte sur le jet, qui est gardé.
- **`C` étend `D20Test`** : `combat` ajoute ses champs (la cible, la distance) et ses effets les lisent.
- **Un bonus ou une difficulté qui n'est pas entier plante** : un `NaN` donnerait un échec silencieux.
- `result` reste à `null` si un effet interrompt la chaîne sans `next()`. Un effet qui veut empêcher le test le refuse (`ctx.refuse`).
