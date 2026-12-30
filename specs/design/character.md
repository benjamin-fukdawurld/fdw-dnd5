# `@fdw-dnd5/character`

Statut : implémenté le 29 décembre 2026 (lot 2), complété le même jour (lot 5, étape 2), puis le 30 décembre 2026 par la création et l'évolution (lot 7), puis par le type d'une créature (lot 8, étape 2). Le lot 9 y ajoute ce qu'une créature sait lancer (`spellcasting`, étape 1), puis le choix des sorts à la création (étape 3).

La fiche d'une créature, et les tests de d20 qui en viennent. Le package remplit les tests ; le pipeline de [`core`](core.md) les lance.

**Hors périmètre** : les points de vie courants, les dégâts et les conditions (`combat`), l'équipement (`equipment`), ce que font les capacités, les traits et les dons en combat (des effets), les sorts ([`magic`](magic.md) ; la fiche dit seulement lesquels), ceux que prépare chaque classe (lot 11).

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
  tools?: string[];
  languages?: string[];
}

interface Character extends Creature {
  classes: { name: string; hitDie: 6 | 8 | 10 | 12; level: number; rolls? }[];
  hitPointsPerLevel?: number;
}

interface SheetTest extends D20Test {
  skill: Skill | null;
  tool?: string;
}

function createCharacter(input): Character;
function levelUp(character, { name, hitDie, roll? }): Character;
function characterLevel(character): number;
function maxHitPoints(character): number;

function abilityCheck(creature, ability, situation?): SheetTest;
function skillCheck(creature, skill, situation?): SheetTest; // + { ability }
function toolCheck(creature, { id, ability }, situation?): SheetTest; // + { ability, skill }
function savingThrow(creature, ability, situation?): SheetTest;
function passiveScore(creature, skill, mode?): number;

function sizeOf(creature): Size;
function sizeGap(creature, other): number;
function jumpDistance(creature, 'long' | 'high', { running }?): number;
```

### La création

```ts
interface Build {
  id: string;
  abilities: { method; scores; rolls? }; // avant les augmentations de l'historique
  species: string | null;
  background: string | null;
  levels: { class: string; roll?: number }[];
  alignment: Alignment | null;
  experience: number | null;
  bonusFeats: number;
  picks: Record<string, string[]>; // par chemin : 'class/fighter/1/skills'
}

function createBuild({ id, ... }): Build;
function pick(build, path, ...options): Build;
function resolveBuild(build, catalog): {
  sheet: Sheet | null;
  missing; choices; issues; unused; complete;
};
function canMulticlass(abilities, characterClass): boolean;

(STANDARD_ARRAY, POINT_COSTS, pointCost, rollScores, misplacedScores);
(EXPERIENCE, experienceFor, levelFor, bonusFeatsFor);

// Ce que donnent une espèce, un historique, une classe, un niveau ou un don
interface Grants { size?; speed?; senses?; saves?; skills?; …; feats?; choices?; spells?; levels? }
interface SpellGrants { id; ability?; cantrips?; prepared? } // prepared : utilisations gratuites, par sort
interface Catalog { common?; species; backgrounds; classes; feats; tools; languages; spells }
```

## Les décisions

- **`Creature` et `Character` sont séparés.** Un monstre a des tests mais ni classe ni niveau : son bonus de maîtrise se lit dans son bloc de statistiques. Seul un personnage le calcule, dans `createCharacter` et `levelUp`.
- **La fiche ne lance rien.** Elle rend un test avec ses bonus nommés, à donner au pipeline avec les effets du jeu.
- **`skill` est dans le test**, pour les effets limités à une compétence. La caractéristique peut changer (intimider par la force).
- **`situation` complète la fiche** : la difficulté, l'avantage, un bonus de plus. Ses bonus s'ajoutent à ceux de la fiche.
- **Les points de vie maximum se calculent**, avec la valeur fixe des dés de vie. Une constitution qui change agit donc sur tous les niveaux. Un dé de vie lancé se garde dans `rolls`, par niveau de la classe.
- **La première classe de la liste est celle du niveau 1**, qui donne son dé de vie entier.
- **`levelUp` garde les champs ajoutés par le jeu.**
- **La taille et les sens sont facultatifs** : une créature sans `size` est de taille M. Les vitesses sont dans `combat`, avec `speed`, car elles ne servent qu'à se déplacer.
- La maîtrise à moitié (Touche-à-tout du barde) est un effet, pas un degré de la fiche.
- **On enregistre les décisions, pas leur résultat.** La fiche se recalcule depuis le `Build`. Revenir sur un choix, même ancien, ne demande donc rien à défaire.
- **Un seul type, `Grants`, pour tout ce qui donne quelque chose.** Une espèce, un historique, une classe, un niveau, un don et une option de choix se lisent de la même façon. Un jeu ajoute les siens sans code.
- **Chaque choix a un chemin**, qui dit d'où il vient. Il ne dépend pas de l'ordre des autres : une réponse reste la bonne quand le personnage gagne un niveau.
- **La résolution suit les niveaux dans l'ordre.** Un don est jugé sur ce qu'était le personnage quand il l'a pris.
- **Une erreur du joueur est une donnée** (`issues`), car une interface doit la montrer. Un identifiant absent du catalogue ou un dé impossible est une erreur du jeu : il plante.
- **Une réponse refusée n'annule pas les autres**, et une réponse sans question attend dans `unused`.
- **Augmenter une caractéristique, c'est la choisir une ou plusieurs fois.** « 2 et 1, ou 1 partout » devient trois choix, deux fois la même au plus.
- **Ce qui est déjà maîtrisé n'est plus proposé.** Un choix qui n'a plus assez d'options en demande moins, pour ne jamais bloquer.
- **L'alignement est facultatif** : aucune règle n'en dépend encore.
- **`levelUp` reste pour une fiche écrite à la main.** Il ne propose aucun choix.
- **Un trait qui n'agit qu'en combat n'est qu'un nom** dans `features` ou `feats`. Son effet est dans `@fdw-dnd5/srd/traits`, que `combat` fait agir.
- **La fiche retient ce que chaque don a augmenté** (`raised`) : la Faveur d'assaut irrésistible compte avec cette caractéristique.
- **L'équipement de départ est dans la fiche** (`items`, `money`), pas dans un inventaire : `character` ne connaît pas les objets. `itemsPicked` donne l'outil choisi ailleurs, comme le jeu du soldat.
- **`carrySizes`** porte la forte carrure du goliath, que `equipment` lit pour sa charge.
- **Une créature sans `type` est humanoïde**, comme toutes les espèces du SRD. L'eau bénite s'en sert ; les monstres du lot 12 auront le leur.
- **Les sorts sont des `Grants` comme les autres** (`spells`), et un choix de type `spell` prend dans la liste d'une classe, à un niveau. Le lot 11 s'en servira pour les classes.
- **Les sorts d'un même `id` s'additionnent**, d'où qu'ils viennent : le trait donne un sort mineur, le lignage les suivants, et un choix la caractéristique. L'entrée n'est sur la fiche qu'une fois celle-ci choisie.
- **`levels` donne la suite d'une option ou d'un don**, au niveau du personnage : un lignage progresse sans que l'espèce connaisse ses options.
- **`spellUses` compte les utilisations, `combatantOf` en fait des ressources** : `character` ne dépend pas d'`effects`.
- **Le catalogue ne connaît d'un sort que son niveau et ses classes** : `character` ne dépend pas de `magic`.
