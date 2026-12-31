import {
  findCombatant,
  isOutside,
  type Combat,
  type CombatState,
  type Context,
  type Result,
} from '@fdw-dnd5/combat';
import type { Spell } from '@fdw-dnd5/magic';
import { CANTRIPS } from './lib/spells/cantrips.js';
import { LEVEL_1 } from './lib/spells/level-1.js';
import { LEVEL_2 } from './lib/spells/level-2.js';
import { LEVEL_3 } from './lib/spells/level-3.js';
import { LEVEL_4 } from './lib/spells/level-4.js';
import type { Name } from './lib/types.js';

const ENTRIES = {
  ...CANTRIPS,
  ...LEVEL_1,
  ...LEVEL_2,
  ...LEVEL_3,
  ...LEVEL_4,
};

export type SpellId = keyof typeof ENTRIES;

/**
 * The spells of the SRD: every cantrip, every spell of levels 1 to 3, and some
 * of level 4, for the `Magic` of `@fdw-dnd5/magic`, or its `MapMagic` for those
 * that last on a map. Each one does what the rules measure; what they leave to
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

export const SPELL_NAMES: Readonly<Record<SpellId, Name>> = {
  'acid-arrow': { en: 'Acid Arrow', fr: 'Flèche acide' },
  'acid-splash': { en: 'Acid Splash', fr: 'Éclaboussure acide' },
  aid: { en: 'Aid', fr: 'Aide' },
  alarm: { en: 'Alarm', fr: 'Alarme' },
  'alter-self': { en: 'Alter Self', fr: 'Modification d’apparence' },
  'animal-friendship': { en: 'Animal Friendship', fr: 'Amitié avec les bêtes' },
  'animal-messenger': { en: 'Animal Messenger', fr: 'Messager animal' },
  'animate-dead': { en: 'Animate Dead', fr: 'Animation des morts' },
  'arcane-lock': { en: 'Arcane Lock', fr: 'Verrou magique' },
  'arcanists-magic-aura': {
    en: 'Arcanist’s Magic Aura',
    fr: 'Aura magique de l’arcaniste',
  },
  augury: { en: 'Augury', fr: 'Augure' },
  bane: { en: 'Bane', fr: 'Fléau' },
  barkskin: { en: 'Barkskin', fr: 'Peau d’écorce' },
  'beacon-of-hope': { en: 'Beacon of Hope', fr: 'Lueur d’espoir' },
  'bestow-curse': { en: 'Bestow Curse', fr: 'Malédiction' },
  bless: { en: 'Bless', fr: 'Bénédiction' },
  blindnessdeafness: { en: 'Blindness/Deafness', fr: 'Cécité/Surdité' },
  blink: { en: 'Blink', fr: 'Clignotement' },
  blur: { en: 'Blur', fr: 'Flou' },
  'burning-hands': { en: 'Burning Hands', fr: 'Mains brûlantes' },
  'call-lightning': { en: 'Call Lightning', fr: 'Appel de la foudre' },
  'calm-emotions': { en: 'Calm Emotions', fr: 'Apaisement des émotions' },
  'charm-person': { en: 'Charm Person', fr: 'Charme-personne' },
  'chill-touch': { en: 'Chill Touch', fr: 'Contact glacial' },
  'chromatic-orb': { en: 'Chromatic Orb', fr: 'Orbe chromatique' },
  clairvoyance: { en: 'Clairvoyance', fr: 'Clairvoyance' },
  'color-spray': { en: 'Color Spray', fr: 'Couleurs éblouissantes' },
  command: { en: 'Command', fr: 'Injonction' },
  'comprehend-languages': {
    en: 'Comprehend Languages',
    fr: 'Compréhension des langues',
  },
  'conjure-animals': { en: 'Conjure Animals', fr: 'Invocation d’animaux' },
  'continual-flame': { en: 'Continual Flame', fr: 'Flamme éternelle' },
  counterspell: { en: 'Counterspell', fr: 'Contresort' },
  'create-food-and-water': {
    en: 'Create Food and Water',
    fr: 'Création de nourriture et d’eau',
  },
  'create-or-destroy-water': {
    en: 'Create or Destroy Water',
    fr: 'Création ou destruction d’eau',
  },
  'cure-wounds': { en: 'Cure Wounds', fr: 'Soin des blessures' },
  'dancing-lights': { en: 'Dancing Lights', fr: 'Lumières dansantes' },
  darkness: { en: 'Darkness', fr: 'Ténèbres' },
  darkvision: { en: 'Darkvision', fr: 'Vision dans le noir' },
  daylight: { en: 'Daylight', fr: 'Lumière du jour' },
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
  'disguise-self': { en: 'Disguise Self', fr: 'Déguisement' },
  'dispel-magic': { en: 'Dispel Magic', fr: 'Dissipation de la magie' },
  'dissonant-whispers': { en: 'Dissonant Whispers', fr: 'Murmures dissonants' },
  'divine-favor': { en: 'Divine Favor', fr: 'Faveur divine' },
  'divine-smite': { en: 'Divine Smite', fr: 'Châtiment divin' },
  'dragons-breath': { en: 'Dragon’s Breath', fr: 'Souffle de dragon' },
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
  'faerie-fire': { en: 'Faerie Fire', fr: 'Lueurs féeriques' },
  'false-life': { en: 'False Life', fr: 'Simulacre de vie' },
  fear: { en: 'Fear', fr: 'Peur' },
  'feather-fall': { en: 'Feather Fall', fr: 'Chute de plume' },
  'find-familiar': { en: 'Find Familiar', fr: 'Appel de familier' },
  'find-steed': { en: 'Find Steed', fr: 'Appel de destrier' },
  'find-traps': { en: 'Find Traps', fr: 'Détection des pièges' },
  'fire-bolt': { en: 'Fire Bolt', fr: 'Trait de feu' },
  fireball: { en: 'Fireball', fr: 'Boule de feu' },
  'flame-blade': { en: 'Flame Blade', fr: 'Lame de feu' },
  'flaming-sphere': { en: 'Flaming Sphere', fr: 'Sphère de feu' },
  'floating-disk': { en: 'Floating Disk', fr: 'Disque flottant' },
  fly: { en: 'Fly', fr: 'Vol' },
  'fog-cloud': { en: 'Fog Cloud', fr: 'Nappe de brouillard' },
  'gaseous-form': { en: 'Gaseous Form', fr: 'Forme gazeuse' },
  'gentle-repose': { en: 'Gentle Repose', fr: 'Préservation des morts' },
  'glyph-of-warding': { en: 'Glyph of Warding', fr: 'Glyphe de protection' },
  goodberry: { en: 'Goodberry', fr: 'Baies nourricières' },
  grease: { en: 'Grease', fr: 'Graisse' },
  guidance: { en: 'Guidance', fr: 'Assistance' },
  'guiding-bolt': { en: 'Guiding Bolt', fr: 'Éclair traçant' },
  'gust-of-wind': { en: 'Gust of Wind', fr: 'Bourrasque' },
  haste: { en: 'Haste', fr: 'Hâte' },
  'healing-word': { en: 'Healing Word', fr: 'Mot de guérison' },
  'heat-metal': { en: 'Heat Metal', fr: 'Métal brûlant' },
  'hellish-rebuke': { en: 'Hellish Rebuke', fr: 'Représailles infernales' },
  heroism: { en: 'Heroism', fr: 'Héroïsme' },
  hex: { en: 'Hex', fr: 'Maléfice' },
  'hideous-laughter': { en: 'Hideous Laughter', fr: 'Fou rire' },
  'hold-person': { en: 'Hold Person', fr: 'Immobilisation de personne' },
  'hunters-mark': { en: 'Hunter’s Mark', fr: 'Marque du chasseur' },
  'hypnotic-pattern': { en: 'Hypnotic Pattern', fr: 'Motif hypnotique' },
  'ice-knife': { en: 'Ice Knife', fr: 'Couteau de glace' },
  identify: { en: 'Identify', fr: 'Identification' },
  'illusory-script': { en: 'Illusory Script', fr: 'Écriture illusoire' },
  'inflict-wounds': { en: 'Inflict Wounds', fr: 'Blessure' },
  invisibility: { en: 'Invisibility', fr: 'Invisibilité' },
  jump: { en: 'Jump', fr: 'Saut' },
  knock: { en: 'Knock', fr: 'Déblocage' },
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
  'locate-object': { en: 'Locate Object', fr: 'Localisation d’objet' },
  longstrider: { en: 'Longstrider', fr: 'Grande foulée' },
  'mage-armor': { en: 'Mage Armor', fr: 'Armure du mage' },
  'mage-hand': { en: 'Mage Hand', fr: 'Main de mage' },
  'magic-circle': { en: 'Magic Circle', fr: 'Cercle magique' },
  'magic-missile': { en: 'Magic Missile', fr: 'Projectile magique' },
  'magic-mouth': { en: 'Magic Mouth', fr: 'Bouche magique' },
  'magic-weapon': { en: 'Magic Weapon', fr: 'Arme magique' },
  'major-image': { en: 'Major Image', fr: 'Image majeure' },
  'mass-healing-word': {
    en: 'Mass Healing Word',
    fr: 'Mot de guérison de groupe',
  },
  'meld-into-stone': { en: 'Meld into Stone', fr: 'Fusion dans la pierre' },
  mending: { en: 'Mending', fr: 'Réparation' },
  message: { en: 'Message', fr: 'Message' },
  'mind-spike': { en: 'Mind Spike', fr: 'Pointe mentale' },
  'minor-illusion': { en: 'Minor Illusion', fr: 'Illusion mineure' },
  'mirror-image': { en: 'Mirror Image', fr: 'Image miroir' },
  'misty-step': { en: 'Misty Step', fr: 'Pas brumeux' },
  moonbeam: { en: 'Moonbeam', fr: 'Rayon de lune' },
  nondetection: { en: 'Nondetection', fr: 'Antidétection' },
  'pass-without-trace': { en: 'Pass without Trace', fr: 'Passage sans trace' },
  'phantasmal-force': { en: 'Phantasmal Force', fr: 'Force fantasmagorique' },
  'phantom-steed': { en: 'Phantom Steed', fr: 'Monture fantôme' },
  'plant-growth': { en: 'Plant Growth', fr: 'Croissance végétale' },
  'poison-spray': { en: 'Poison Spray', fr: 'Bouffée de poison' },
  'prayer-of-healing': { en: 'Prayer of Healing', fr: 'Prière de guérison' },
  prestidigitation: { en: 'Prestidigitation', fr: 'Prestidigitation' },
  'produce-flame': { en: 'Produce Flame', fr: 'Flamme' },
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
  'ray-of-enfeeblement': {
    en: 'Ray of Enfeeblement',
    fr: 'Rayon affaiblissant',
  },
  'ray-of-frost': { en: 'Ray of Frost', fr: 'Rayon de givre' },
  'ray-of-sickness': { en: 'Ray of Sickness', fr: 'Rayon empoisonné' },
  'remove-curse': { en: 'Remove Curse', fr: 'Levée de malédiction' },
  resistance: { en: 'Resistance', fr: 'Résistance' },
  revivify: { en: 'Revivify', fr: 'Retour à la vie' },
  'rope-trick': { en: 'Rope Trick', fr: 'Corde enchantée' },
  'sacred-flame': { en: 'Sacred Flame', fr: 'Flamme sacrée' },
  sanctuary: { en: 'Sanctuary', fr: 'Sanctuaire' },
  'scorching-ray': { en: 'Scorching Ray', fr: 'Rayon ardent' },
  'searing-smite': { en: 'Searing Smite', fr: 'Châtiment ardent' },
  'see-invisibility': { en: 'See Invisibility', fr: 'Voir l’invisible' },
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
  suggestion: { en: 'Suggestion', fr: 'Suggestion' },
  thaumaturgy: { en: 'Thaumaturgy', fr: 'Thaumaturgie' },
  thunderwave: { en: 'Thunderwave', fr: 'Vague tonnante' },
  'tiny-hut': { en: 'Tiny Hut', fr: 'Petite hutte' },
  tongues: { en: 'Tongues', fr: 'Don des langues' },
  'true-strike': { en: 'True Strike', fr: 'Coup assuré' },
  'unseen-servant': { en: 'Unseen Servant', fr: 'Serviteur invisible' },
  'vampiric-touch': { en: 'Vampiric Touch', fr: 'Caresse vampirique' },
  'vicious-mockery': { en: 'Vicious Mockery', fr: 'Moquerie cruelle' },
  'wall-of-fire': { en: 'Wall of Fire', fr: 'Mur de feu' },
  'warding-bond': { en: 'Warding Bond', fr: 'Lien de protection' },
  'water-breathing': { en: 'Water Breathing', fr: 'Respiration aquatique' },
  'water-walk': { en: 'Water Walk', fr: 'Marche sur l’eau' },
  web: { en: 'Web', fr: 'Toile d’araignée' },
  'wind-wall': { en: 'Wind Wall', fr: 'Mur de vent' },
  'zone-of-truth': { en: 'Zone of Truth', fr: 'Zone de vérité' },
};
