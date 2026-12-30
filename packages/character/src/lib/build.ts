import {
  ABILITIES,
  proficiencyBonus,
  type Ability,
  type AbilityScores,
  type DamageType,
} from '@fdw-dnd5/core';
import { createCharacter } from './character.js';
import { levelFor } from './experience.js';
import type {
  Catalog,
  CharacterClass,
  Choice,
  ChoiceKind,
  Feat,
  Grants,
  Progression,
  SpellUses,
  Training,
} from './options.js';
import {
  POINT_BUDGET,
  misplacedScores,
  pointCost,
  type ScoreChoice,
} from './scores.js';
import { SKILLS, type Skill } from './skills.js';
import type { Character, ClassLevel, Sense, Spellcasting } from './types.js';

/** What a class asks of who has several, and some feats of everyone. */
const REQUIRED_SCORE = 13;

export type Alignment =
  | 'lawful-good'
  | 'neutral-good'
  | 'chaotic-good'
  | 'lawful-neutral'
  | 'neutral'
  | 'chaotic-neutral'
  | 'lawful-evil'
  | 'neutral-evil'
  | 'chaotic-evil';

/**
 * Every decision of the player, and nothing else: the sheet is worked out from
 * it. Plain data; `null` for what is not decided yet.
 */
export interface Build {
  id: string;
  abilities: ScoreChoice;
  /** The ids of the catalog. */
  species: string | null;
  background: string | null;
  /** One class for each level, with the roll of the hit die if there is one. */
  levels: { class: string; roll?: number }[];
  alignment: Alignment | null;
  /** `null` when the game master says when to gain a level. */
  experience: number | null;
  /** The feats that the game master gives besides the levels. */
  bonusFeats: number;
  /** What was picked, by the path of the choice. */
  picks: Record<string, string[]>;
}

/** The sheet of a character, with what its origin and its classes gave. */
export interface Sheet extends Character {
  species: string | null;
  background: string | null;
  alignment: Alignment | null;
  tools: string[];
  languages: string[];
  /** In feet. */
  speed: number;
  resistances: DamageType[];
  training: Training;
  /** In the order they were taken; twice for one taken again. */
  feats: string[];
  features: string[];
  /** By feat, the abilities it raised, once for each point. */
  raised: Record<string, Ability[]>;
  /** The resources of its free spells: how many between two long rests. */
  spellUses: Record<string, number>;
  /** What it starts with: how many of each item, before any purchase. */
  items: Record<string, number>;
  /** What it starts with, in copper pieces. */
  money: number;
}

/** A choice of the character, made or not. */
export interface OfferedChoice {
  /** Where it comes from: `class/fighter/1/skills`. The key of its picks. */
  path: string;
  kind: ChoiceKind;
  /** How many to pick, or fewer if there is not enough to pick from. */
  count: number;
  /** How many are still to pick. */
  left: number;
  /** What can be picked, whatever was picked here. */
  options: string[];
  /** What was picked and counts. */
  picked: string[];
}

export type IssueCode =
  /** The choice has no such option. */
  | 'not-offered'
  /** The character already has it, or picked it twice. */
  | 'already-known'
  /** The score is as high as this allows. */
  | 'at-maximum'
  | 'too-many'
  /** An ability, a level or a feature is missing. */
  | 'prerequisite'
  /** The method does not give this score. */
  | 'impossible-score'
  /** The scores cost too many points. */
  | 'over-budget'
  /** Not enough of it for the level. */
  | 'not-enough-experience';

/** Something to correct. */
export interface Issue {
  /** The path of a choice, `abilities`, `experience` or `levels/<level>`. */
  path: string;
  code: IssueCode;
  /** What is refused. */
  value: string;
}

export interface Resolution {
  /** As far as the build goes; `null` without a class or all the scores. */
  sheet: Sheet | null;
  /** The steps not taken yet. The alignment is optional. */
  missing: ('abilities' | 'species' | 'background' | 'class')[];
  /** In the order they come. */
  choices: OfferedChoice[];
  issues: Issue[];
  /** The paths of picks that no choice asks for any more. */
  unused: string[];
  /** Nothing is missing, left to pick or to correct. */
  complete: boolean;
}

/** A build with nothing decided, except what is given. */
export function createBuild(input: Pick<Build, 'id'> & Partial<Build>): Build {
  return {
    abilities: { method: 'standard-array', scores: {} },
    species: null,
    background: null,
    levels: [],
    alignment: null,
    experience: null,
    bonusFeats: 0,
    picks: {},
    ...input,
  };
}

/** Answers a choice, in place of what was picked there. */
export function pick(
  build: Build,
  path: string,
  ...options: readonly string[]
): Build {
  return { ...build, picks: { ...build.picks, [path]: [...options] } };
}

/** Whether these scores are enough to have this class among several. */
export function canMulticlass(
  abilities: AbilityScores,
  { primary }: Pick<CharacterClass, 'primary'>,
): boolean {
  return primary.every((group) =>
    group.some((ability) => abilities[ability] >= REQUIRED_SCORE),
  );
}

function find<T>(
  entries: Readonly<Record<string, T>>,
  what: string,
  id: string,
): T {
  if (!Object.hasOwn(entries, id)) throw new Error(`Unknown ${what} "${id}"`);
  return entries[id];
}

const isSkill = (option: string): option is Skill =>
  Object.hasOwn(SKILLS, option);

/** A choice waiting for its turn, and the feat it comes from. */
interface Pending {
  path: string;
  choice: Choice;
  feat: Feat | null;
}

/** The spells of one id, as they come. */
interface Known {
  ability: Ability | null;
  cantrips: Set<string>;
  prepared: Map<string, SpellUses>;
}

/** Follows a build from level 1, as the sheet grows. */
class Resolver {
  readonly choices: OfferedChoice[] = [];
  readonly issues: Issue[] = [];

  private readonly scores: AbilityScores;
  /** Without all the scores, what depends on them is not checked. */
  private readonly scored: boolean;
  private level = 0;
  private size: Grants['size'];
  private speed = 0;
  private hitPointsPerLevel = 0;
  private carrySizes = 0;
  private money = 0;
  private readonly items: Record<string, number> = {};
  private readonly itemsPicked: string[] = [];
  private readonly senses: Partial<Record<Sense, number>> = {};
  private readonly saves = new Set<Ability>();
  private readonly skills = new Set<Skill>();
  private readonly tools = new Set<string>();
  private readonly languages = new Set<string>();
  private readonly armor = new Set<Training['armor'][number]>();
  private readonly weapons = new Set<string>();
  private readonly resistances = new Set<DamageType>();
  private readonly features = new Set<string>();
  private readonly feats: string[] = [];
  private readonly raised: Record<string, Ability[]> = {};
  private readonly classes: ClassLevel[] = [];
  private readonly spells = new Map<string, Known>();
  private readonly pending: Pending[] = [];
  /** What some options and feats give at the levels to come. */
  private readonly later: { levels: Grants['levels']; path: string }[] = [];
  /** The answers to the choice that a feat taken again must change. */
  private readonly distinct: Record<string, string[]> = {};

  constructor(
    private readonly build: Build,
    private readonly catalog: Catalog,
  ) {
    const { scores } = build.abilities;
    this.scored = ABILITIES.every((ability) => scores[ability] !== undefined);
    this.scores = Object.fromEntries(
      ABILITIES.map((ability) => [ability, scores[ability] ?? 10]),
    ) as AbilityScores;
  }

  resolve(): Resolution {
    const { build, catalog } = this;
    const { levels, picks } = build;
    const species =
      build.species === null
        ? null
        : find(catalog.species, 'species', build.species);
    const background =
      build.background === null
        ? null
        : find(catalog.backgrounds, 'background', build.background);
    this.checkScores();
    this.checkExperience();

    // Without a class, there is still the origin to choose.
    for (let level = 1; level <= Math.max(1, levels.length); level += 1) {
      this.level = level;
      if (level === 1) this.grant(catalog.common, 'common');
      if (species) this.grantLevel(species, `species/${species.id}`, level);
      for (const { levels: next, path } of [...this.later]) {
        this.grant(next?.[level], `${path}/${level}`);
      }
      if (level === 1 && background) {
        this.grant(background, `background/${background.id}`);
      }
      if (level <= levels.length) this.gainLevel(levels[level - 1]);
      this.settle();
    }
    for (let index = 1; index <= build.bonusFeats; index += 1) {
      this.grant({ choices: [{ id: 'feat', kind: 'feat' }] }, `bonus/${index}`);
      this.settle();
    }

    const missing: Resolution['missing'] = [];
    if (!this.scored) missing.push('abilities');
    if (!species) missing.push('species');
    if (!background) missing.push('background');
    if (levels.length === 0) missing.push('class');
    const { choices, issues } = this;
    const asked = new Set(choices.map(({ path }) => path));
    return {
      sheet: this.sheet(),
      missing,
      choices,
      issues,
      unused: Object.keys(picks).filter((path) => !asked.has(path)),
      complete:
        missing.length === 0 &&
        issues.length === 0 &&
        choices.every(({ left }) => left === 0),
    };
  }

  private checkScores(): void {
    const { abilities } = this.build;
    const misplaced = misplacedScores(abilities);
    for (const ability of misplaced) {
      this.refuse('abilities', 'impossible-score', ability);
      this.scores[ability] = 10;
    }
    if (abilities.method === 'point-cost' && misplaced.length === 0) {
      const cost = pointCost(abilities.scores);
      if (cost > POINT_BUDGET) {
        this.refuse('abilities', 'over-budget', String(cost));
      }
    }
  }

  private checkExperience(): void {
    const { experience, levels } = this.build;
    if (experience !== null && levels.length > levelFor(experience)) {
      this.refuse('experience', 'not-enough-experience', String(experience));
    }
  }

  private refuse(path: string, code: IssueCode, value: string): void {
    this.issues.push({ path, code, value });
  }

  private gainLevel({ class: id, roll }: Build['levels'][number]): void {
    const taken = find(this.catalog.classes, 'class', id);
    let known = this.classes.find(({ name }) => name === id);
    if (!known) {
      if (this.classes.length > 0) this.checkMulticlass(taken);
      known = { name: id, hitDie: taken.hitDie, level: 0 };
      this.classes.push(known);
    }
    known.level += 1;
    if (roll !== undefined) {
      known.rolls = { ...known.rolls, [known.level]: roll };
    }
    const path = `class/${id}`;
    if (known.level > 1) this.grantLevel(taken, path, known.level);
    else {
      const first = this.classes.length === 1;
      this.grant(first ? taken : taken.multiclass, `${path}/1`);
      this.grant(taken.levels?.[1], `${path}/1`);
    }
  }

  private checkMulticlass(next: CharacterClass): void {
    const classes = this.classes.map(({ name }) => this.catalog.classes[name]);
    for (const needed of [...classes, next]) {
      if (this.scored && !canMulticlass(this.scores, needed)) {
        this.refuse(`levels/${this.level}`, 'prerequisite', needed.id);
      }
    }
  }

  private grantLevel(from: Progression, path: string, level: number): void {
    if (level === 1) this.grant(from, path);
    this.grant(from.levels?.[level], `${path}/${level}`);
  }

  /** Gives what is not a choice, and puts the choices in line. */
  private grant(
    grants: Grants | undefined,
    path: string,
    feat: Feat | null = null,
    given: Readonly<Record<string, string>> = {},
  ): void {
    if (!grants) return;
    this.size = grants.size ?? this.size;
    this.speed = Math.max(this.speed, grants.speed ?? 0);
    this.hitPointsPerLevel += grants.hitPointsPerLevel ?? 0;
    this.carrySizes = Math.max(this.carrySizes, grants.carrySizes ?? 0);
    this.money += grants.money ?? 0;
    for (const [item, count] of Object.entries(grants.items ?? {})) {
      this.own(item, count);
    }
    this.itemsPicked.push(...(grants.itemsPicked ?? []));
    for (const [sense, feet] of Object.entries(grants.senses ?? {})) {
      const known = this.senses[sense as Sense] ?? 0;
      this.senses[sense as Sense] = Math.max(known, feet);
    }
    grants.saves?.forEach((save) => this.saves.add(save));
    grants.skills?.forEach((skill) => this.skills.add(skill));
    grants.tools?.forEach((tool) => this.tools.add(tool));
    grants.languages?.forEach((language) => this.languages.add(language));
    grants.armor?.forEach((armor) => this.armor.add(armor));
    grants.weapons?.forEach((weapon) => this.weapons.add(weapon));
    grants.resistances?.forEach((type) => this.resistances.add(type));
    grants.features?.forEach((feature) => this.features.add(feature));
    grants.feats?.forEach(({ id, picks }) => this.takeFeat(id, path, picks));
    if (grants.spells) {
      const { id, ability, cantrips = [], prepared = {} } = grants.spells;
      const known = this.spellsOf(id);
      known.ability = ability ?? known.ability;
      cantrips.forEach((spell) => known.cantrips.add(spell));
      for (const [spell, uses] of Object.entries(prepared)) {
        known.prepared.set(spell, uses);
      }
    }

    for (const choice of grants.choices ?? []) {
      const pending = { path: `${path}/${choice.id}`, choice, feat };
      if (Object.hasOwn(given, choice.id)) this.take(pending, given[choice.id]);
      else this.pending.push(pending);
    }
  }

  /** What an option or a feat gives, now and at the levels to come. */
  private grantOnwards(
    grants: Grants,
    path: string,
    feat: Feat | null,
    given?: Readonly<Record<string, string>>,
  ): void {
    this.grant(grants, path, feat, given);
    const { levels } = grants;
    if (!levels) return;
    for (let level = 1; level <= this.level; level += 1) {
      this.grant(levels[level], `${path}/${level}`);
    }
    this.later.push({ levels, path });
  }

  private spellsOf(id: string): Known {
    const known = this.spells.get(id) ?? {
      ability: null,
      cantrips: new Set(),
      prepared: new Map(),
    };
    this.spells.set(id, known);
    return known;
  }

  private own(item: string, count: number): void {
    const { items } = this;
    items[item] = (Object.hasOwn(items, item) ? items[item] : 0) + count;
  }

  private takeFeat(
    id: string,
    path: string,
    picks?: Readonly<Record<string, string>>,
  ): void {
    const feat = find(this.catalog.feats, 'feat', id);
    this.feats.push(id);
    this.grantOnwards(feat, `${path}/${id}`, feat, picks);
  }

  /** Reads the picks of the choices in line, and of those they lead to. */
  private settle(): void {
    for (
      let next = this.pending.shift();
      next !== undefined;
      next = this.pending.shift()
    ) {
      this.offer(next);
    }
  }

  private offer(pending: Pending): void {
    const { path, choice } = pending;
    const options = this.candidates(choice).filter(
      (option) => this.refusal(pending, option, []) === null,
    );
    const count = Math.min(choice.count ?? 1, this.room(choice, options));
    const offered: OfferedChoice = {
      path,
      kind: choice.kind,
      count,
      left: count,
      options,
      picked: [],
    };
    // Before the choices that a pick leads to.
    this.choices.push(offered);
    const { picks } = this.build;
    for (const option of Object.hasOwn(picks, path) ? picks[path] : []) {
      const code =
        this.refusal(pending, option, offered.picked) ??
        (offered.left === 0 ? 'too-many' : null);
      if (code) this.refuse(path, code, option);
      else {
        offered.picked.push(option);
        offered.left -= 1;
        this.take(pending, option);
      }
    }
  }

  /** How many picks these options allow. */
  private room(choice: Choice, options: readonly string[]): number {
    if (choice.kind !== 'ability') return options.length;
    const { each = 1, max = 20 } = choice;
    return (options as Ability[]).reduce(
      (sum, ability) => sum + Math.min(each, max - this.scores[ability]),
      0,
    );
  }

  /** Everything the choice may offer, whoever the character is. */
  private candidates(choice: Choice): readonly string[] {
    const { tools, languages, feats, spells } = this.catalog;
    switch (choice.kind) {
      case 'skill':
        return choice.from ?? Object.keys(SKILLS);
      case 'tool':
        return choice.from ?? tools;
      case 'proficiency':
        return [...Object.keys(SKILLS), ...tools];
      case 'language':
        return choice.from ?? languages;
      case 'ability':
        return choice.from ?? ABILITIES;
      case 'feat':
        return Object.keys(feats).filter(
          (id) => choice.categories?.includes(feats[id].category) ?? true,
        );
      case 'spell':
        return Object.keys(spells).filter(
          (id) =>
            spells[id].level === choice.level &&
            spells[id].classes.includes(choice.list),
        );
      case 'option':
        return Object.keys(choice.options);
    }
  }

  /** Why this cannot be picked now, after what was `picked` there. */
  private refusal(
    { choice, feat }: Pending,
    option: string,
    picked: readonly string[],
  ): IssueCode | null {
    if (!this.candidates(choice).includes(option)) return 'not-offered';
    switch (choice.kind) {
      case 'skill':
      case 'tool':
      case 'proficiency':
        return this.skills.has(option as Skill) || this.tools.has(option)
          ? 'already-known'
          : null;
      case 'language':
        return this.languages.has(option) ? 'already-known' : null;
      case 'ability': {
        const { each = 1, max = 20 } = choice;
        if (this.scores[option as Ability] >= max) return 'at-maximum';
        const times = picked.filter((other) => other === option).length;
        return times >= each ? 'already-known' : null;
      }
      case 'feat':
        return this.featRefusal(this.catalog.feats[option]);
      case 'spell': {
        const { cantrips, prepared } = this.spellsOf(choice.to);
        return cantrips.has(option) || prepared.has(option)
          ? 'already-known'
          : null;
      }
      case 'option': {
        const before =
          feat && this.isDistinct(feat, choice) ? this.distinct[feat.id] : [];
        return picked.includes(option) || before?.includes(option)
          ? 'already-known'
          : null;
      }
    }
  }

  private isDistinct({ repeatable }: Feat, { id }: Choice): boolean {
    return typeof repeatable === 'object' && repeatable.distinct === id;
  }

  private featRefusal(feat: Feat): IssueCode | null {
    const { id, repeatable, requires = {}, choices = [] } = feat;
    const times = this.feats.filter((taken) => taken === id).length;
    let limit = repeatable ? Infinity : 1;
    for (const choice of choices) {
      if (this.isDistinct(feat, choice)) limit = this.candidates(choice).length;
    }
    if (times >= limit) return 'already-known';

    const { level = 1, abilities, feature } = requires;
    const able =
      !this.scored ||
      !abilities ||
      abilities.some((ability) => this.scores[ability] >= REQUIRED_SCORE);
    return this.level >= level &&
      able &&
      (feature === undefined || this.features.has(feature))
      ? null
      : 'prerequisite';
  }

  /** Gives what was picked. */
  private take({ path, choice, feat }: Pending, option: string): void {
    switch (choice.kind) {
      case 'skill':
      case 'tool':
      case 'proficiency':
        if (isSkill(option)) this.skills.add(option);
        else this.tools.add(option);
        break;
      case 'language':
        this.languages.add(option);
        break;
      case 'ability':
        this.scores[option as Ability] += 1;
        if (feat) (this.raised[feat.id] ??= []).push(option as Ability);
        break;
      case 'feat':
        this.takeFeat(option, path);
        break;
      case 'spell': {
        const { cantrips, prepared } = this.spellsOf(choice.to);
        if (choice.level === 0) cantrips.add(option);
        else prepared.set(option, choice.uses ?? 0);
        break;
      }
      case 'option':
        if (feat && this.isDistinct(feat, choice)) {
          (this.distinct[feat.id] ??= []).push(option);
        }
        this.grantOnwards(
          find(choice.options, `option of ${path}`, option),
          `${path}/${option}`,
          feat,
        );
        break;
    }
  }

  private sheet(): Sheet | null {
    if (!this.scored || this.classes.length === 0) return null;
    const { id, species, background, alignment } = this.build;
    // Now that every choice has been read.
    for (const { path, picked } of this.choices) {
      if (this.itemsPicked.includes(path)) {
        for (const tool of picked) this.own(tool, 1);
      }
    }
    const spellUses: Record<string, number> = {};
    const bonus = proficiencyBonus(this.level);
    const spellcasting = [...this.spells].flatMap(
      ([source, { ability, cantrips, prepared }]): Spellcasting[] => {
        // Still to choose.
        if (ability === null) return [];
        const free: Record<string, string> = {};
        for (const [spell, uses] of prepared) {
          if (uses === 0) continue;
          free[spell] = `${source}:${spell}`;
          spellUses[free[spell]] = uses === 'proficiency-bonus' ? bonus : uses;
        }
        return [
          {
            id: source,
            ability,
            cantrips: [...cantrips],
            prepared: [...prepared.keys()],
            ...(Object.keys(free).length > 0 && { free }),
          },
        ];
      },
    );
    const character = createCharacter({
      id,
      abilities: this.scores,
      classes: this.classes,
      saves: [...this.saves],
      skills: Object.fromEntries(
        [...this.skills].map((skill) => [skill, 'proficient']),
      ),
      size: this.size,
      senses: this.senses,
      hitPointsPerLevel: this.hitPointsPerLevel,
      ...(this.carrySizes > 0 && { carrySizes: this.carrySizes }),
      ...(spellcasting.length > 0 && { spellcasting }),
    });
    return {
      ...character,
      species,
      background,
      alignment,
      tools: [...this.tools],
      languages: [...this.languages],
      // Without a species yet, the speed of most of them.
      speed: this.speed || 30,
      resistances: [...this.resistances],
      training: { armor: [...this.armor], weapons: [...this.weapons] },
      feats: [...this.feats],
      features: [...this.features],
      raised: { ...this.raised },
      spellUses,
      items: { ...this.items },
      money: this.money,
    };
  }
}

/**
 * Works out the sheet of a character from the decisions of its player, with
 * the choices that they open and what is wrong with them. Level by level: a
 * feat is judged on what the character was when it took it. Throws on an id
 * that the catalog does not have, and on an impossible hit die.
 */
export function resolveBuild(build: Build, catalog: Catalog): Resolution {
  return new Resolver(build, catalog).resolve();
}
