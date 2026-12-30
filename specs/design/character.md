# `@fdw-dnd5/character`

Statut : implémenté le 29 décembre 2026 (lot 2), complété le même jour (lot 5, étape 2).

La fiche d'une créature, et les tests de d20 qui en viennent. Le package remplit les tests ; le pipeline de [`core`](core.md) les lance.

**Hors périmètre** : les points de vie courants, les dégâts et les conditions (`combat`), l'équipement (`equipment`), les capacités de classe et les dons (des effets), les sorts, l'historique et l'espèce.

## L'API

```ts
interface Creature {
  id: string;
  abilities: AbilityScores;
  proficiencyBonus: number;
  saves: Ability[]; // les sauvegardes maîtrisées
  skills: Partial<Record<Skill, 'proficient' | 'expert'>>;
  size?: Size; // 'medium' par défaut
  senses?: { blindsight?; darkvision?; tremorsense?; truesight? }; // en pieds
}

interface Character extends Creature {
  classes: { name: string; hitDie: 6 | 8 | 10 | 12; level: number }[];
}

interface SheetTest extends D20Test {
  skill: Skill | null;
}

function createCharacter(input): Character;
function levelUp(character, { name, hitDie }): Character;
function characterLevel(character): number;
function maxHitPoints(character): number;

function abilityCheck(creature, ability, situation?): SheetTest;
function skillCheck(creature, skill, situation?): SheetTest; // + { ability }
function savingThrow(creature, ability, situation?): SheetTest;
function passiveScore(creature, skill, mode?): number;

function sizeOf(creature): Size;
function sizeGap(creature, other): number;
function jumpDistance(creature, 'long' | 'high', { running }?): number;
```

## Les décisions

- **`Creature` et `Character` sont séparés.** Un monstre a des tests mais ni classe ni niveau : son bonus de maîtrise se lit dans son bloc de statistiques. Seul un personnage le calcule, dans `createCharacter` et `levelUp`.
- **La fiche ne lance rien.** Elle rend un test avec ses bonus nommés, à donner au pipeline avec les effets du jeu.
- **`skill` est dans le test**, pour les effets limités à une compétence. La caractéristique peut changer (intimider par la force).
- **`situation` complète la fiche** : la difficulté, l'avantage, un bonus de plus. Ses bonus s'ajoutent à ceux de la fiche.
- **Les points de vie maximum se calculent**, avec la valeur fixe des dés de vie. Une constitution qui change agit donc sur tous les niveaux. Les points de vie tirés aux dés ne sont pas prévus.
- **La première classe de la liste est celle du niveau 1**, qui donne son dé de vie entier.
- **`levelUp` garde les champs ajoutés par le jeu.**
- **La taille et les sens sont facultatifs** : une créature sans `size` est de taille M. Les vitesses sont dans `combat`, avec `speed`, car elles ne servent qu'à se déplacer.
- La maîtrise à moitié (Touche-à-tout du barde) est un effet, pas un degré de la fiche.
