import {
  findCombatant,
  isOutside,
  valueOf,
  type Combat,
  type CombatState,
  type Context,
  type Result,
} from '@fdw-dnd5/combat';
import type { CastRequest, Casting, Spell, Spells } from '@fdw-dnd5/magic';
import { rollDice, type Roller } from '@fdw-tgk/dice';
import { CANTRIPS } from './lib/spells/cantrips.js';
import { LEVEL_1 } from './lib/spells/level-1.js';
import { LEVEL_2 } from './lib/spells/level-2.js';
import { LEVEL_3 } from './lib/spells/level-3.js';
import { LEVEL_4 } from './lib/spells/level-4.js';
import { LEVEL_5 } from './lib/spells/level-5.js';
import { LEVEL_6 } from './lib/spells/level-6.js';
import { LEVEL_7 } from './lib/spells/level-7.js';
import { LEVEL_8 } from './lib/spells/level-8.js';
import { LEVEL_9 } from './lib/spells/level-9.js';
import type { Name } from './lib/types.js';

const ENTRIES = {
  ...CANTRIPS,
  ...LEVEL_1,
  ...LEVEL_2,
  ...LEVEL_3,
  ...LEVEL_4,
  ...LEVEL_5,
  ...LEVEL_6,
  ...LEVEL_7,
  ...LEVEL_8,
  ...LEVEL_9,
};

export type SpellId = keyof typeof ENTRIES;

/**
 * The spells of the SRD, all of them, for the `Magic` of `@fdw-dnd5/magic`, or
 * its `MapMagic` for those that last on a map. Each one does what the rules measure; what they leave to
 * the game is in `SPELL_TEXTS`, of `@fdw-dnd5/srd/spell-texts`.
 */
export const SPELLS = Object.fromEntries(
  Object.entries<Omit<Spell, 'id'>>(ENTRIES).map(([id, spell]) => [
    id,
    { id, ...spell },
  ]),
) as Readonly<Record<SpellId, Spell>>;

/**
 * The action that Haste adds, once in each turn of its bearer: what `act` does
 * takes it in place of the usual one. `act` is an attack, with a weapon, or the
 * Dash, Disengage, Hide or Utilize action.
 */
export function hasten<C extends CombatState, T>(
  ctx: Context<C>,
  combat: Combat<C>,
  id: string,
  act: (ctx: Context<C>) => Promise<Result<T>>,
): Promise<Result<T>> {
  return combat.action(ctx, 'Hasten', async (child) => {
    const { effects, budget } = findCombatant(child.value, id);
    const haste = effects.find((effect) => effect.id === 'haste');
    const isItsTurn = isOutside(child.value) || child.value.turn.current === id;
    if (!haste || haste.data['used'] === true || !isItsTurn) {
      return child.refuse({ code: 'combat.no-follow-up', detail: { id } });
    }
    combat.apply(child, id, { ...haste, data: { ...haste.data, used: true } });
    combat.change(child, id, (value) => ({
      ...value,
      budget: { ...budget, action: true, attacks: 0 },
    }));
    const run = await act(child);
    if (run.status === 'failure') return child.refuse(run.reason);
    // A single attack, and the usual action is still there.
    combat.change(child, id, (value) => ({
      ...value,
      budget: {
        ...value.budget,
        action: budget.action,
        attacks: budget.attacks,
      },
    }));
    return run.value;
  });
}

/** What `wish` needs of a `Magic` or of a `MapMagic`. */
interface Wishing<C extends CombatState, R, T> {
  readonly combat: Combat<C>;
  readonly spells: Spells;
  cast(
    ctx: Context<C>,
    id: string,
    spell: string,
    request?: Pick<CastRequest, 'source' | 'slot'>,
  ): Promise<Result<Casting>>;
  produce(
    ctx: Context<C>,
    id: string,
    spell: string,
    request?: R,
  ): Promise<Result<T>>;
}

/**
 * Wishes for another spell, of level 8 or lower, which takes effect at once:
 * neither its time nor its components count. Gives what it did; `null` when the
 * wish was countered. For the other wishes, cast `wish` with its option.
 */
export function wish<C extends CombatState, R, T>(
  ctx: Context<C>,
  magic: Wishing<C, R, T>,
  id: string,
  spell: string,
  {
    request,
    ...way
  }: Pick<CastRequest, 'source' | 'slot'> & { request?: R } = {},
): Promise<Result<T | null>> {
  return magic.combat.action(ctx, `Wish: ${spell}`, async (child) => {
    if (!Object.hasOwn(magic.spells, spell) || magic.spells[spell].level > 8) {
      throw new Error(`No wish for "${spell}"`);
    }
    const run = await magic.cast(child, id, 'wish', way);
    const { counteredBy } = valueOf(child, run);
    if (counteredBy !== undefined) return null;
    return valueOf(child, await magic.produce(child, id, spell, request));
  });
}

/**
 * What the stress of a wish does besides, when it is no other spell: for how
 * many days the strength of the caster is 3, and whether it can never wish
 * again. The rest is in the effect `wish`.
 */
export function wishToll(roller: Roller): { days: number; lost: boolean } {
  return {
    days: rollDice('2d4', roller).total,
    lost: rollDice('1d100', roller).total <= 33,
  };
}

/** How well who teleports knows where it goes. */
export type Familiarity =
  | 'permanent-circle'
  | 'linked-object'
  | 'very-familiar'
  | 'seen-casually'
  | 'viewed-once'
  | 'false-destination';

/** Up to what roll of a d100: a mishap, a similar area, off target. */
const ARRIVALS: Readonly<Record<Familiarity, [number, number, number]>> = {
  'permanent-circle': [0, 0, 0],
  'linked-object': [0, 0, 0],
  'very-familiar': [5, 13, 24],
  'seen-casually': [33, 43, 53],
  'viewed-once': [43, 53, 73],
  'false-destination': [50, 100, 100],
};

const DIRECTIONS = [
  ...(['east', 'southeast', 'south', 'southwest'] as const),
  ...(['west', 'northwest', 'north', 'northeast'] as const),
];

/** Where a Teleport leads. */
export interface Arrival {
  where: 'on-target' | 'off-target' | 'similar-area';
  /** How far from the destination, and which way, when it is off target. */
  miles?: number;
  direction?: (typeof DIRECTIONS)[number];
  /** How many times the journey hurt everyone. */
  mishaps: number;
}

/**
 * Where the Teleport spell leads those who travel, once it is cast: each mishap
 * hurts them all, and the dice are rolled again. The game moves them.
 */
export function teleportAway<C extends CombatState>(
  ctx: Context<C>,
  combat: Combat<C>,
  ids: readonly string[],
  familiarity: Familiarity,
): Promise<Result<Arrival>> {
  return combat.action(ctx, 'Teleport away', async (child) => {
    const { roller } = combat;
    const [mishap, similar, off] = ARRIVALS[familiarity];
    const roll = () => rollDice('1d100', roller).total;
    let mishaps = 0;
    let rolled = roll();
    for (; rolled <= mishap; rolled = roll()) {
      mishaps += 1;
      for (const target of ids) {
        if (findCombatant(child.value, target).dead) continue;
        const request = {
          target,
          spell: { id: 'teleport', level: 7, hit: false },
          parts: [{ dice: '3d10', type: 'force' as const }],
        };
        valueOf(child, await combat.damage(child, request));
      }
    }
    if (rolled <= similar) return { where: 'similar-area', mishaps };
    if (rolled > off) return { where: 'on-target', mishaps };
    return {
      where: 'off-target',
      miles: rollDice('2d12', roller).total,
      direction: DIRECTIONS[rollDice('1d8', roller).total - 1],
      mishaps,
    };
  });
}

export const SPELL_NAMES: Readonly<Record<SpellId, Name>> = {
  'acid-arrow': { en: 'Acid Arrow', fr: 'Flèche acide' },
  'acid-splash': { en: 'Acid Splash', fr: 'Éclaboussure acide' },
  aid: { en: 'Aid', fr: 'Aide' },
  alarm: { en: 'Alarm', fr: 'Alarme' },
  'alter-self': { en: 'Alter Self', fr: 'Modification d’apparence' },
  'animal-friendship': { en: 'Animal Friendship', fr: 'Amitié avec les bêtes' },
  'animal-messenger': { en: 'Animal Messenger', fr: 'Messager animal' },
  'animate-dead': { en: 'Animate Dead', fr: 'Animation des morts' },
  'animate-objects': { en: 'Animate Objects', fr: 'Animation des objets' },
  'antilife-shell': { en: 'Antilife Shell', fr: 'Coquille antivie' },
  'arcane-eye': { en: 'Arcane Eye', fr: 'Œil magique' },
  'arcane-hand': { en: 'Arcane Hand', fr: 'Main arcanique' },
  'arcane-lock': { en: 'Arcane Lock', fr: 'Verrou magique' },
  'arcanists-magic-aura': {
    en: 'Arcanist’s Magic Aura',
    fr: 'Aura magique de l’arcaniste',
  },
  augury: { en: 'Augury', fr: 'Augure' },
  'aura-of-life': { en: 'Aura of Life', fr: 'Aura de vie' },
  awaken: { en: 'Awaken', fr: 'Éveil' },
  bane: { en: 'Bane', fr: 'Fléau' },
  banishment: { en: 'Banishment', fr: 'Bannissement' },
  barkskin: { en: 'Barkskin', fr: 'Peau d’écorce' },
  'beacon-of-hope': { en: 'Beacon of Hope', fr: 'Lueur d’espoir' },
  'bestow-curse': { en: 'Bestow Curse', fr: 'Malédiction' },
  'black-tentacles': { en: 'Black Tentacles', fr: 'Tentacules noirs' },
  'blade-barrier': { en: 'Blade Barrier', fr: 'Barrière de lames' },
  bless: { en: 'Bless', fr: 'Bénédiction' },
  blight: { en: 'Blight', fr: 'Flétrissement' },
  blindnessdeafness: { en: 'Blindness/Deafness', fr: 'Cécité/Surdité' },
  blink: { en: 'Blink', fr: 'Clignotement' },
  blur: { en: 'Blur', fr: 'Flou' },
  'burning-hands': { en: 'Burning Hands', fr: 'Mains brûlantes' },
  'call-lightning': { en: 'Call Lightning', fr: 'Appel de la foudre' },
  'calm-emotions': { en: 'Calm Emotions', fr: 'Apaisement des émotions' },
  'chain-lightning': { en: 'Chain Lightning', fr: 'Chaîne d’éclairs' },
  'charm-monster': { en: 'Charm Monster', fr: 'Charme-monstre' },
  'charm-person': { en: 'Charm Person', fr: 'Charme-personne' },
  'chill-touch': { en: 'Chill Touch', fr: 'Contact glacial' },
  'chromatic-orb': { en: 'Chromatic Orb', fr: 'Orbe chromatique' },
  'circle-of-death': { en: 'Circle of Death', fr: 'Cercle de mort' },
  clairvoyance: { en: 'Clairvoyance', fr: 'Clairvoyance' },
  cloudkill: { en: 'Cloudkill', fr: 'Brume mortelle' },
  'color-spray': { en: 'Color Spray', fr: 'Couleurs éblouissantes' },
  command: { en: 'Command', fr: 'Injonction' },
  commune: { en: 'Commune', fr: 'Communion' },
  'commune-with-nature': {
    en: 'Commune with Nature',
    fr: 'Communion avec la nature',
  },
  'comprehend-languages': {
    en: 'Comprehend Languages',
    fr: 'Compréhension des langues',
  },
  compulsion: { en: 'Compulsion', fr: 'Compulsion' },
  'cone-of-cold': { en: 'Cone of Cold', fr: 'Cône de froid' },
  confusion: { en: 'Confusion', fr: 'Confusion' },
  'conjure-animals': { en: 'Conjure Animals', fr: 'Invocation d’animaux' },
  'conjure-elemental': {
    en: 'Conjure Elemental',
    fr: 'Invocation d’élémentaire',
  },
  'conjure-fey': { en: 'Conjure Fey', fr: 'Invocation de fée' },
  'conjure-minor-elementals': {
    en: 'Conjure Minor Elementals',
    fr: 'Invocation d’élémentaires mineurs',
  },
  'conjure-woodland-beings': {
    en: 'Conjure Woodland Beings',
    fr: 'Invocation d’êtres sylvestres',
  },
  'contact-other-plane': {
    en: 'Contact Other Plane',
    fr: 'Contact avec un autre plan',
  },
  contagion: { en: 'Contagion', fr: 'Contagion' },
  contingency: { en: 'Contingency', fr: 'Prévoyance' },
  'continual-flame': { en: 'Continual Flame', fr: 'Flamme éternelle' },
  'control-water': { en: 'Control Water', fr: 'Contrôle de l’eau' },
  counterspell: { en: 'Counterspell', fr: 'Contresort' },
  'create-food-and-water': {
    en: 'Create Food and Water',
    fr: 'Création de nourriture et d’eau',
  },
  'create-or-destroy-water': {
    en: 'Create or Destroy Water',
    fr: 'Création ou destruction d’eau',
  },
  'create-undead': { en: 'Create Undead', fr: 'Création de mort-vivant' },
  creation: { en: 'Creation', fr: 'Création' },
  'cure-wounds': { en: 'Cure Wounds', fr: 'Soin des blessures' },
  'dancing-lights': { en: 'Dancing Lights', fr: 'Lumières dansantes' },
  darkness: { en: 'Darkness', fr: 'Ténèbres' },
  darkvision: { en: 'Darkvision', fr: 'Vision dans le noir' },
  daylight: { en: 'Daylight', fr: 'Lumière du jour' },
  'death-ward': { en: 'Death Ward', fr: 'Protection contre la mort' },
  'detect-evil-and-good': {
    en: 'Detect Evil and Good',
    fr: 'Détection du bien et du mal',
  },
  'detect-magic': { en: 'Detect Magic', fr: 'Détection de la magie' },
  'detect-poison-and-disease': {
    en: 'Detect Poison and Disease',
    fr: 'Détection du poison et des maladies',
  },
  'detect-thoughts': { en: 'Detect Thoughts', fr: 'Détection des pensées' },
  'dimension-door': { en: 'Dimension Door', fr: 'Porte dimensionnelle' },
  'disguise-self': { en: 'Disguise Self', fr: 'Déguisement' },
  disintegrate: { en: 'Disintegrate', fr: 'Désintégration' },
  'dispel-evil-and-good': {
    en: 'Dispel Evil and Good',
    fr: 'Dissipation du mal et du bien',
  },
  'dispel-magic': { en: 'Dispel Magic', fr: 'Dissipation de la magie' },
  'dissonant-whispers': { en: 'Dissonant Whispers', fr: 'Murmures dissonants' },
  divination: { en: 'Divination', fr: 'Divination' },
  'divine-favor': { en: 'Divine Favor', fr: 'Faveur divine' },
  'divine-smite': { en: 'Divine Smite', fr: 'Châtiment divin' },
  'dominate-beast': { en: 'Dominate Beast', fr: 'Domination de bête' },
  'dominate-person': { en: 'Dominate Person', fr: 'Domination de personne' },
  'dragons-breath': { en: 'Dragon’s Breath', fr: 'Souffle de dragon' },
  dream: { en: 'Dream', fr: 'Songe' },
  druidcraft: { en: 'Druidcraft', fr: 'Art druidique' },
  'eldritch-blast': { en: 'Eldritch Blast', fr: 'Décharge occulte' },
  elementalism: { en: 'Elementalism', fr: 'Élémentalisme' },
  'enhance-ability': {
    en: 'Enhance Ability',
    fr: 'Amélioration de caractéristique',
  },
  enlargereduce: { en: 'Enlarge/Reduce', fr: 'Agrandissement/Rapetissement' },
  'ensnaring-strike': { en: 'Ensnaring Strike', fr: 'Frappe piégeuse' },
  entangle: { en: 'Entangle', fr: 'Enchevêtrement' },
  enthrall: { en: 'Enthrall', fr: 'Discours captivant' },
  'expeditious-retreat': { en: 'Expeditious Retreat', fr: 'Repli expéditif' },
  eyebite: { en: 'Eyebite', fr: 'Mauvais œil' },
  fabricate: { en: 'Fabricate', fr: 'Fabrication' },
  'faerie-fire': { en: 'Faerie Fire', fr: 'Lueurs féeriques' },
  'faithful-hound': { en: 'Faithful Hound', fr: 'Chien fidèle' },
  'false-life': { en: 'False Life', fr: 'Simulacre de vie' },
  fear: { en: 'Fear', fr: 'Peur' },
  'feather-fall': { en: 'Feather Fall', fr: 'Chute de plume' },
  'find-familiar': { en: 'Find Familiar', fr: 'Appel de familier' },
  'find-steed': { en: 'Find Steed', fr: 'Appel de destrier' },
  'find-the-path': { en: 'Find the Path', fr: 'Orientation' },
  'find-traps': { en: 'Find Traps', fr: 'Détection des pièges' },
  'fire-bolt': { en: 'Fire Bolt', fr: 'Trait de feu' },
  'fire-shield': { en: 'Fire Shield', fr: 'Bouclier de feu' },
  fireball: { en: 'Fireball', fr: 'Boule de feu' },
  'flame-blade': { en: 'Flame Blade', fr: 'Lame de feu' },
  'flame-strike': { en: 'Flame Strike', fr: 'Colonne de flamme' },
  'flaming-sphere': { en: 'Flaming Sphere', fr: 'Sphère de feu' },
  'flesh-to-stone': { en: 'Flesh to Stone', fr: 'Pétrification' },
  'floating-disk': { en: 'Floating Disk', fr: 'Disque flottant' },
  fly: { en: 'Fly', fr: 'Vol' },
  'fog-cloud': { en: 'Fog Cloud', fr: 'Nappe de brouillard' },
  forbiddance: { en: 'Forbiddance', fr: 'Interdiction' },
  'freedom-of-movement': {
    en: 'Freedom of Movement',
    fr: 'Liberté de mouvement',
  },
  'freezing-sphere': { en: 'Freezing Sphere', fr: 'Sphère glaciale' },
  'gaseous-form': { en: 'Gaseous Form', fr: 'Forme gazeuse' },
  geas: { en: 'Geas', fr: 'Quête' },
  'gentle-repose': { en: 'Gentle Repose', fr: 'Préservation des morts' },
  'giant-insect': { en: 'Giant Insect', fr: 'Insecte géant' },
  'globe-of-invulnerability': {
    en: 'Globe of Invulnerability',
    fr: 'Globe d’invulnérabilité',
  },
  'glyph-of-warding': { en: 'Glyph of Warding', fr: 'Glyphe de protection' },
  goodberry: { en: 'Goodberry', fr: 'Baies nourricières' },
  grease: { en: 'Grease', fr: 'Graisse' },
  'greater-invisibility': {
    en: 'Greater Invisibility',
    fr: 'Invisibilité supérieure',
  },
  'greater-restoration': {
    en: 'Greater Restoration',
    fr: 'Restauration supérieure',
  },
  'guardian-of-faith': { en: 'Guardian of Faith', fr: 'Gardien de la foi' },
  'guards-and-wards': { en: 'Guards and Wards', fr: 'Protections et sceaux' },
  guidance: { en: 'Guidance', fr: 'Assistance' },
  'guiding-bolt': { en: 'Guiding Bolt', fr: 'Éclair traçant' },
  'gust-of-wind': { en: 'Gust of Wind', fr: 'Bourrasque' },
  hallow: { en: 'Hallow', fr: 'Sanctification' },
  'hallucinatory-terrain': {
    en: 'Hallucinatory Terrain',
    fr: 'Terrain hallucinatoire',
  },
  harm: { en: 'Harm', fr: 'Contamination' },
  haste: { en: 'Haste', fr: 'Hâte' },
  heal: { en: 'Heal', fr: 'Guérison' },
  'healing-word': { en: 'Healing Word', fr: 'Mot de guérison' },
  'heat-metal': { en: 'Heat Metal', fr: 'Métal brûlant' },
  'hellish-rebuke': { en: 'Hellish Rebuke', fr: 'Représailles infernales' },
  'heroes-feast': { en: 'Heroes’ Feast', fr: 'Festin des héros' },
  heroism: { en: 'Heroism', fr: 'Héroïsme' },
  hex: { en: 'Hex', fr: 'Maléfice' },
  'hideous-laughter': { en: 'Hideous Laughter', fr: 'Fou rire' },
  'hold-monster': { en: 'Hold Monster', fr: 'Immobilisation de monstre' },
  'hold-person': { en: 'Hold Person', fr: 'Immobilisation de personne' },
  'hunters-mark': { en: 'Hunter’s Mark', fr: 'Marque du chasseur' },
  'hypnotic-pattern': { en: 'Hypnotic Pattern', fr: 'Motif hypnotique' },
  'ice-knife': { en: 'Ice Knife', fr: 'Couteau de glace' },
  'ice-storm': { en: 'Ice Storm', fr: 'Tempête de grêle' },
  identify: { en: 'Identify', fr: 'Identification' },
  'illusory-script': { en: 'Illusory Script', fr: 'Écriture illusoire' },
  'inflict-wounds': { en: 'Inflict Wounds', fr: 'Blessure' },
  'insect-plague': { en: 'Insect Plague', fr: 'Fléau d’insectes' },
  'instant-summons': { en: 'Instant Summons', fr: 'Convocation instantanée' },
  invisibility: { en: 'Invisibility', fr: 'Invisibilité' },
  'irresistible-dance': { en: 'Irresistible Dance', fr: 'Danse irrésistible' },
  jump: { en: 'Jump', fr: 'Saut' },
  knock: { en: 'Knock', fr: 'Déblocage' },
  'legend-lore': { en: 'Legend Lore', fr: 'Mythes et légendes' },
  'lesser-restoration': {
    en: 'Lesser Restoration',
    fr: 'Restauration partielle',
  },
  levitate: { en: 'Levitate', fr: 'Lévitation' },
  light: { en: 'Light', fr: 'Lumière' },
  'lightning-bolt': { en: 'Lightning Bolt', fr: 'Éclair' },
  'locate-animals-or-plants': {
    en: 'Locate Animals or Plants',
    fr: 'Localisation d’animaux ou de plantes',
  },
  'locate-creature': { en: 'Locate Creature', fr: 'Localisation de créature' },
  'locate-object': { en: 'Locate Object', fr: 'Localisation d’objet' },
  longstrider: { en: 'Longstrider', fr: 'Grande foulée' },
  'mage-armor': { en: 'Mage Armor', fr: 'Armure du mage' },
  'mage-hand': { en: 'Mage Hand', fr: 'Main de mage' },
  'magic-circle': { en: 'Magic Circle', fr: 'Cercle magique' },
  'magic-jar': { en: 'Magic Jar', fr: 'Urne magique' },
  'magic-missile': { en: 'Magic Missile', fr: 'Projectile magique' },
  'magic-mouth': { en: 'Magic Mouth', fr: 'Bouche magique' },
  'magic-weapon': { en: 'Magic Weapon', fr: 'Arme magique' },
  'major-image': { en: 'Major Image', fr: 'Image majeure' },
  'mass-cure-wounds': { en: 'Mass Cure Wounds', fr: 'Soins de groupe' },
  'mass-healing-word': {
    en: 'Mass Healing Word',
    fr: 'Mot de guérison de groupe',
  },
  'mass-suggestion': { en: 'Mass Suggestion', fr: 'Suggestion de groupe' },
  'meld-into-stone': { en: 'Meld into Stone', fr: 'Fusion dans la pierre' },
  mending: { en: 'Mending', fr: 'Réparation' },
  message: { en: 'Message', fr: 'Message' },
  'mind-spike': { en: 'Mind Spike', fr: 'Pointe mentale' },
  'minor-illusion': { en: 'Minor Illusion', fr: 'Illusion mineure' },
  'mirror-image': { en: 'Mirror Image', fr: 'Image miroir' },
  mislead: { en: 'Mislead', fr: 'Double illusoire' },
  'misty-step': { en: 'Misty Step', fr: 'Pas brumeux' },
  'modify-memory': { en: 'Modify Memory', fr: 'Modification de mémoire' },
  moonbeam: { en: 'Moonbeam', fr: 'Rayon de lune' },
  'move-earth': { en: 'Move Earth', fr: 'Glissement de terrain' },
  nondetection: { en: 'Nondetection', fr: 'Antidétection' },
  'pass-without-trace': { en: 'Pass without Trace', fr: 'Passage sans trace' },
  passwall: { en: 'Passwall', fr: 'Passe-muraille' },
  'phantasmal-force': { en: 'Phantasmal Force', fr: 'Force fantasmagorique' },
  'phantasmal-killer': { en: 'Phantasmal Killer', fr: 'Assassin imaginaire' },
  'phantom-steed': { en: 'Phantom Steed', fr: 'Monture fantôme' },
  'planar-ally': { en: 'Planar Ally', fr: 'Allié planaire' },
  'planar-binding': { en: 'Planar Binding', fr: 'Entrave planaire' },
  'plant-growth': { en: 'Plant Growth', fr: 'Croissance végétale' },
  'poison-spray': { en: 'Poison Spray', fr: 'Bouffée de poison' },
  polymorph: { en: 'Polymorph', fr: 'Métamorphose' },
  'prayer-of-healing': { en: 'Prayer of Healing', fr: 'Prière de guérison' },
  prestidigitation: { en: 'Prestidigitation', fr: 'Prestidigitation' },
  'private-sanctum': { en: 'Private Sanctum', fr: 'Sanctuaire privé' },
  'produce-flame': { en: 'Produce Flame', fr: 'Flamme' },
  'programmed-illusion': {
    en: 'Programmed Illusion',
    fr: 'Illusion programmée',
  },
  'protection-from-energy': {
    en: 'Protection from Energy',
    fr: 'Protection contre une énergie',
  },
  'protection-from-evil-and-good': {
    en: 'Protection from Evil and Good',
    fr: 'Protection contre le bien et le mal',
  },
  'protection-from-poison': {
    en: 'Protection from Poison',
    fr: 'Protection contre le poison',
  },
  'purify-food-and-drink': {
    en: 'Purify Food and Drink',
    fr: 'Purification de la nourriture et de l’eau',
  },
  'raise-dead': { en: 'Raise Dead', fr: 'Rappel à la vie' },
  'ray-of-enfeeblement': {
    en: 'Ray of Enfeeblement',
    fr: 'Rayon affaiblissant',
  },
  'ray-of-frost': { en: 'Ray of Frost', fr: 'Rayon de givre' },
  'ray-of-sickness': { en: 'Ray of Sickness', fr: 'Rayon empoisonné' },
  reincarnate: { en: 'Reincarnate', fr: 'Réincarnation' },
  'remove-curse': { en: 'Remove Curse', fr: 'Levée de malédiction' },
  'resilient-sphere': { en: 'Resilient Sphere', fr: 'Sphère résiliente' },
  resistance: { en: 'Resistance', fr: 'Résistance' },
  revivify: { en: 'Revivify', fr: 'Retour à la vie' },
  'rope-trick': { en: 'Rope Trick', fr: 'Corde enchantée' },
  'sacred-flame': { en: 'Sacred Flame', fr: 'Flamme sacrée' },
  sanctuary: { en: 'Sanctuary', fr: 'Sanctuaire' },
  'scorching-ray': { en: 'Scorching Ray', fr: 'Rayon ardent' },
  scrying: { en: 'Scrying', fr: 'Scrutation' },
  'searing-smite': { en: 'Searing Smite', fr: 'Châtiment ardent' },
  'secret-chest': { en: 'Secret Chest', fr: 'Coffre secret' },
  'see-invisibility': { en: 'See Invisibility', fr: 'Voir l’invisible' },
  seeming: { en: 'Seeming', fr: 'Apparence trompeuse' },
  sending: { en: 'Sending', fr: 'Message à distance' },
  shatter: { en: 'Shatter', fr: 'Fracassement' },
  shield: { en: 'Shield', fr: 'Bouclier' },
  'shield-of-faith': { en: 'Shield of Faith', fr: 'Bouclier de la foi' },
  shillelagh: { en: 'Shillelagh', fr: 'Gourdin magique' },
  'shining-smite': { en: 'Shining Smite', fr: 'Châtiment éclatant' },
  'shocking-grasp': { en: 'Shocking Grasp', fr: 'Poigne électrique' },
  silence: { en: 'Silence', fr: 'Silence' },
  'silent-image': { en: 'Silent Image', fr: 'Image silencieuse' },
  sleep: { en: 'Sleep', fr: 'Sommeil' },
  'sleet-storm': { en: 'Sleet Storm', fr: 'Tempête de grésil' },
  slow: { en: 'Slow', fr: 'Lenteur' },
  'sorcerous-burst': { en: 'Sorcerous Burst', fr: 'Explosion ensorcelée' },
  'spare-the-dying': { en: 'Spare the Dying', fr: 'Épargner les mourants' },
  'speak-with-animals': {
    en: 'Speak with Animals',
    fr: 'Communication avec les animaux',
  },
  'speak-with-dead': {
    en: 'Speak with Dead',
    fr: 'Communication avec les morts',
  },
  'speak-with-plants': {
    en: 'Speak with Plants',
    fr: 'Communication avec les plantes',
  },
  'spider-climb': { en: 'Spider Climb', fr: 'Pattes d’araignée' },
  'spike-growth': { en: 'Spike Growth', fr: 'Croissance d’épines' },
  'spirit-guardians': { en: 'Spirit Guardians', fr: 'Esprits gardiens' },
  'spiritual-weapon': { en: 'Spiritual Weapon', fr: 'Arme spirituelle' },
  'starry-wisp': { en: 'Starry Wisp', fr: 'Feu follet étoilé' },
  'stinking-cloud': { en: 'Stinking Cloud', fr: 'Nuage nauséabond' },
  'stone-shape': { en: 'Stone Shape', fr: 'Façonnage de la pierre' },
  stoneskin: { en: 'Stoneskin', fr: 'Peau de pierre' },
  suggestion: { en: 'Suggestion', fr: 'Suggestion' },
  'summon-dragon': { en: 'Summon Dragon', fr: 'Convocation de dragon' },
  sunbeam: { en: 'Sunbeam', fr: 'Rayon de soleil' },
  telekinesis: { en: 'Telekinesis', fr: 'Télékinésie' },
  'telepathic-bond': { en: 'Telepathic Bond', fr: 'Lien télépathique' },
  'teleportation-circle': {
    en: 'Teleportation Circle',
    fr: 'Cercle de téléportation',
  },
  thaumaturgy: { en: 'Thaumaturgy', fr: 'Thaumaturgie' },
  thunderwave: { en: 'Thunderwave', fr: 'Vague tonnante' },
  'tiny-hut': { en: 'Tiny Hut', fr: 'Petite hutte' },
  tongues: { en: 'Tongues', fr: 'Don des langues' },
  'transport-via-plants': {
    en: 'Transport via Plants',
    fr: 'Transport végétal',
  },
  'tree-stride': { en: 'Tree Stride', fr: 'Passage par les arbres' },
  'true-seeing': { en: 'True Seeing', fr: 'Vision suprême' },
  'true-strike': { en: 'True Strike', fr: 'Coup assuré' },
  'unseen-servant': { en: 'Unseen Servant', fr: 'Serviteur invisible' },
  'vampiric-touch': { en: 'Vampiric Touch', fr: 'Caresse vampirique' },
  'vicious-mockery': { en: 'Vicious Mockery', fr: 'Moquerie cruelle' },
  'vitriolic-sphere': { en: 'Vitriolic Sphere', fr: 'Sphère de vitriol' },
  'wall-of-fire': { en: 'Wall of Fire', fr: 'Mur de feu' },
  'wall-of-force': { en: 'Wall of Force', fr: 'Mur de force' },
  'wall-of-ice': { en: 'Wall of Ice', fr: 'Mur de glace' },
  'wall-of-stone': { en: 'Wall of Stone', fr: 'Mur de pierre' },
  'wall-of-thorns': { en: 'Wall of Thorns', fr: 'Mur d’épines' },
  'warding-bond': { en: 'Warding Bond', fr: 'Lien de protection' },
  'water-breathing': { en: 'Water Breathing', fr: 'Respiration aquatique' },
  'water-walk': { en: 'Water Walk', fr: 'Marche sur l’eau' },
  web: { en: 'Web', fr: 'Toile d’araignée' },
  'wind-walk': { en: 'Wind Walk', fr: 'Vent divin' },
  'wind-wall': { en: 'Wind Wall', fr: 'Mur de vent' },
  'word-of-recall': { en: 'Word of Recall', fr: 'Mot de retour' },
  'zone-of-truth': { en: 'Zone of Truth', fr: 'Zone de vérité' },
  'arcane-sword': { en: 'Arcane Sword', fr: 'Épée arcanique' },
  'conjure-celestial': { en: 'Conjure Celestial', fr: 'Invocation de céleste' },
  'delayed-blast-fireball': {
    en: 'Delayed Blast Fireball',
    fr: 'Boule de feu à retardement',
  },
  'divine-word': { en: 'Divine Word', fr: 'Parole divine' },
  etherealness: { en: 'Etherealness', fr: 'Forme éthérée' },
  'finger-of-death': { en: 'Finger of Death', fr: 'Doigt de mort' },
  'fire-storm': { en: 'Fire Storm', fr: 'Tempête de feu' },
  forcecage: { en: 'Forcecage', fr: 'Cage de force' },
  'magnificent-mansion': { en: 'Magnificent Mansion', fr: 'Manoir somptueux' },
  'mirage-arcane': { en: 'Mirage Arcane', fr: 'Mirage' },
  'plane-shift': { en: 'Plane Shift', fr: 'Changement de plan' },
  'prismatic-spray': { en: 'Prismatic Spray', fr: 'Embruns prismatiques' },
  'project-image': { en: 'Project Image', fr: 'Image projetée' },
  regenerate: { en: 'Regenerate', fr: 'Régénération' },
  resurrection: { en: 'Resurrection', fr: 'Résurrection' },
  'reverse-gravity': { en: 'Reverse Gravity', fr: 'Inversion de la gravité' },
  sequester: { en: 'Sequester', fr: 'Isolement' },
  simulacrum: { en: 'Simulacrum', fr: 'Simulacre' },
  symbol: { en: 'Symbol', fr: 'Symbole' },
  teleport: { en: 'Teleport', fr: 'Téléportation' },
  'animal-shapes': { en: 'Animal Shapes', fr: 'Formes animales' },
  'antimagic-field': { en: 'Antimagic Field', fr: 'Champ antimagie' },
  'antipathy-sympathy': { en: 'Antipathy/Sympathy', fr: 'Aversion/attirance' },
  befuddlement: { en: 'Befuddlement', fr: 'Hébétement' },
  clone: { en: 'Clone', fr: 'Clone' },
  'control-weather': { en: 'Control Weather', fr: 'Contrôle du climat' },
  demiplane: { en: 'Demiplane', fr: 'Demi-plan' },
  'dominate-monster': { en: 'Dominate Monster', fr: 'Domination de monstre' },
  earthquake: { en: 'Earthquake', fr: 'Tremblement de terre' },
  glibness: { en: 'Glibness', fr: 'Bagou' },
  'holy-aura': { en: 'Holy Aura', fr: 'Aura sacrée' },
  'incendiary-cloud': { en: 'Incendiary Cloud', fr: 'Nuage incendiaire' },
  maze: { en: 'Maze', fr: 'Labyrinthe' },
  'mind-blank': { en: 'Mind Blank', fr: 'Esprit impénétrable' },
  'power-word-stun': {
    en: 'Power Word Stun',
    fr: 'Mot de pouvoir étourdissant',
  },
  sunburst: { en: 'Sunburst', fr: 'Explosion solaire' },
  tsunami: { en: 'Tsunami', fr: 'Tsunami' },
  'astral-projection': { en: 'Astral Projection', fr: 'Projection astrale' },
  foresight: { en: 'Foresight', fr: 'Prémonition' },
  gate: { en: 'Gate', fr: 'Portail' },
  imprisonment: { en: 'Imprisonment', fr: 'Emprisonnement' },
  'mass-heal': { en: 'Mass Heal', fr: 'Guérison de groupe' },
  'meteor-swarm': { en: 'Meteor Swarm', fr: 'Nuée de météores' },
  'power-word-heal': { en: 'Power Word Heal', fr: 'Mot de pouvoir guérisseur' },
  'power-word-kill': { en: 'Power Word Kill', fr: 'Mot de pouvoir mortel' },
  'prismatic-wall': { en: 'Prismatic Wall', fr: 'Mur prismatique' },
  shapechange: { en: 'Shapechange', fr: 'Changement de forme' },
  'storm-of-vengeance': { en: 'Storm of Vengeance', fr: 'Tempête vengeresse' },
  'time-stop': { en: 'Time Stop', fr: 'Arrêt du temps' },
  'true-polymorph': { en: 'True Polymorph', fr: 'Métamorphose suprême' },
  'true-resurrection': { en: 'True Resurrection', fr: 'Résurrection suprême' },
  weird: { en: 'Weird', fr: 'Ennemi subconscient' },
  wish: { en: 'Wish', fr: 'Souhait' },
};
