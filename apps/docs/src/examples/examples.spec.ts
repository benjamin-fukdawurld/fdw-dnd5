import attack from './attack.js';
import camp from './camp.js';
import character from './character.js';
import crypt from './crypt.js';
import dragon from './dragon.js';
import duel from './duel.js';
import effects from './effects.js';
import fight from './fight.js';
import gear from './gear.js';
import hero from './hero.js';
import initiative from './initiative.js';
import market from './market.js';
import moonbeam from './moonbeam.js';
import ride from './ride.js';
import sewers from './sewers.js';
import skirmish from './skirmish.js';
import spells from './spells.js';
import stolenTurns from './stolen-turns.js';
import thicket from './thicket.js';
import vault from './vault.js';

/** What the live examples of the tutorials print. */
async function output(run: (log: (line: string) => void) => Promise<void>) {
  const lines: string[] = [];
  await run((line) => lines.push(line));
  return lines;
}

describe('the live examples', () => {
  it('attack: misses, hits with Bless, then meets Shield', async () => {
    expect(await output(attack)).toEqual([
      '16 against 17: miss',
      '18 against 17: hit',
      '18 against 22: miss',
      '- Bless',
      '- Roll the d20',
      '- Shield',
      '- Resolve the test',
    ]);
  });

  it('initiative: rolls it, then sorts the turns', async () => {
    expect(await output(initiative)).toEqual([
      'knight: [12] gives 12',
      'goblin: [9, 15] gives 11',
      'First: knight',
    ]);
  });

  it('character: rolls from the sheet, then gains a level', async () => {
    expect(await output(character)).toEqual([
      '31 hit points',
      'Passive perception: 13',
      'stealth: dexterity 3, expertise 4',
      '= 15',
      'save: wisdom 1',
      '= 9',
      '38 hit points',
      'stealth: dexterity 3, expertise 6',
      '= 17',
    ]);
  });

  it('gear: attacks, then hides with and without the mail', async () => {
    expect(await output(gear)).toEqual([
      'AC 18: chain-mail 16 + shield 2',
      'Longsword',
      '[12] gives 17',
      '1d8 + 3 slashing',
      'Stealth in chain mail',
      '[15, 6] gives 8',
      'Without the mail: AC 14',
      '[15] gives 17',
    ]);
  });

  it('effects: rerolls with Bless, then the orc breaks free', async () => {
    expect(await output(effects)).toEqual([
      'Bless lasts until {"id":"doran","round":11,"phase":"start"}',
      'doran rerolls a 3',
      '[14,6] gives 21',
      'critical: true, 12 damage',
      'Round 1, the orc is paralyzed',
      'Round 2, the orc is free',
    ]);
  });

  it('hero: answers each choice, then gains three levels', async () => {
    expect(await output(hero)).toEqual([
      'common/languages: 2 to pick',
      'background/soldier/abilities: 3 to pick',
      'background/soldier/gaming-set: 1 to pick',
      'background/soldier/equipment: 1 to pick',
      'class/fighter/1/skills: 2 to pick',
      'class/fighter/1/equipment: 1 to pick',
      'class/fighter/1/fighting-style: 1 to pick',
      '---',
      'class/fighter/1/skills: 1 to pick',
      'class/fighter/1/skills: athletics is already-known',
      '---',
      'Complete',
      '---',
      'class/fighter/4/feat: 1 to pick',
      'Strength 18, 43 hit points',
      'savage-attacker, defense, grappler',
      'Resists poison, wears chain-mail',
    ]);
  });

  it('skirmish: strikes twice, then knocks out who runs', async () => {
    expect(await output(skirmish)).toEqual([
      'advantage: mastery:vex, [5,14]',
      '3 damage, without the dexterity',
      'Bonus action left: true',
      'combat.damaged {"id":"orc","amount":7}',
      'combat.damaged {"id":"orc","amount":3}',
      'mira, use a reaction for opportunity-attack? Yes',
      'The orc: combat.no-movement',
      'combat.damaged {"id":"orc","amount":7}',
      'combat.knocked-out {"id":"orc"}',
      'The orc: 1 hit point',
    ]);
  });

  it('ride: charges, falls off, then sees the orc dive', async () => {
    expect(await output(ride)).toEqual([
      "Lance, Lance d'arçon",
      'horse, mira, orc',
      'The parapet: +2',
      'combat.damaged {"id":"orc","amount":9}',
      'orc, use a reaction for dive? Yes',
      'combat.pushed {"id":"horse","by":"orc","feet":5}',
      'combat.unseated {"id":"mira","mount":"horse"}',
      'combat.damaged {"id":"orc","amount":4}',
      'Mira rides: false',
    ]);
  });

  it('crypt: slips past the orc, then burns who waits', async () => {
    expect(await output(crypt)).toEqual([
      'The archer in sight: dim',
      'To the doorway: 20 feet',
      'orc: opportunity-attack',
      '3 squares, 1 attack',
      'The archer in sight: clear',
      'archer, burned: 0 hit points',
      'brute, saved: 8 hit points',
      'Mira ends in (5, 3)',
    ]);
  });

  it('dragon: flies, burns two raiders, then strikes', async () => {
    expect(await output(dragon)).toEqual([
      'breath-weapon, draconic-flight, hit-dice:d10',
      'rhaz 18, pim 11, grish 9',
      'grish uses relentless-endurance',
      'grish: 1 HP left',
      'pim: 13 HP left',
      'combat.damaged, combat.damaged, combat.damaged, combat.downed',
      'Breaths left: 2',
    ]);
  });

  it('market: sells the mail, then makes arrows', async () => {
    expect(await output(market)).toEqual([
      '18 GP, 148.36 lb: free',
      'In the backpack: 1 caltrops, 1 crowbar, 2 oil, 10 rations, 1 tinderbox',
      'In chain mail: 20 feet',
      '10.5 GP, 106.3 lb: free',
      '10.5 GP, 90.3 lb: free',
      'The friend: 16 lb',
      'Arrows: 20, then 16',
      'Arrow: 8 hours of work',
      '9 GP, 95.98 lb: free',
    ]);
  });

  it('sewers: burns, poisons, then falls ill', async () => {
    expect(await output(sewers)).toEqual([
      'thug: 11 HP, burning',
      'thug: 9 HP, prone',
      'mira: 16 HP, sewer-plague',
      'Day 1: exhaustion 0',
      'Day 2: exhaustion 1',
      'Day 3: exhaustion 2',
      'Day 4: exhaustion 3',
      'Day 5: exhaustion 2',
      'mira: 16 HP, sewer-plague',
      '20 feet, then 25',
    ]);
  });

  it('camp: rests at noon, then twice in the night', async () => {
    expect(await output(camp)).toEqual([
      'mira: 1 h, finished',
      'mira: 27/44 HP, 3d10 left',
      'Asleep: mira',
      'mira: 3 h, interrupted',
      'elion: 3 h, interrupted',
      'Awake: true',
      'mira: 6 h, finished',
      'mira: 44/44 HP, 5d10 left',
      'elion: 2 h, finished',
      'elion: 44/44 HP, 5d10 left',
      'Inspiration: 1',
      'mira: combat.no-rest',
    ]);
  });

  it('spells: holds a thug, then loses the concentration', async () => {
    expect(await output(spells)).toEqual([
      'hold-person on thug: affected ',
      'healing-word refused: combat.slot-used',
      'After oren: oren 38 HP, concentrates on hold-person',
      'After thug: oren 38 HP, concentrates on hold-person',
      'After goblin: oren 32 HP, concentrates on hold-person',
      'healing-word on oren: affected 8',
      'sacred-flame on thug: affected 13',
      'After oren: oren 38 HP, concentrates on hold-person',
      'After thug: oren 38 HP, concentrates on hold-person',
      'After goblin: oren 30 HP, concentrates on nothing',
      'Slots: 3/4, 2/3, 2/2',
      'On the thug: 0 effect',
    ]);
  });

  it('moonbeam: greases a corridor, then moves a beam over it', async () => {
    expect(await output(moonbeam)).toEqual([
      'Grease on 6,2 7,2',
      'Light in the beam: dim',
      'ghoul goes 2 squares, stopped: combat.prone',
      'The turn of the ghoul ends: ghoul 30, brute 30',
      'Moonbeam moves: success, ghoul 18, brute 30',
      'The turn of the ghoul ends: ghoul 13, brute 30',
      'Without the concentration: grease:isha',
    ]);
  });

  it('thicket: chains an orb, tears vines, smites and asks the dead', async () => {
    expect(await output(thicket)).toEqual([
      'entangle, nera: nothing',
      'entangle, bran: caught',
      'chromatic-orb, skeleton: 14 damage',
      'chromatic-orb, hermit: 9 damage',
      'bran tears the vines: 21',
      'spiritual-weapon, hermit: 10 damage',
      'bran may cast divine-smite with spell-slot:1 or spell-slot:2 or spell-slot:3',
      'bran hits: 21 damage',
      'spiritual-weapon, hermit: 11 damage',
      'The hermit is dead: true',
      'speak-with-dead, up to the game: You grant the semblance of life to a corpse of your choice within range, allowing it to answer questions you pose.',
    ]);
  });

  it('vault: raises a wall of force, breaks it, and sends a cloud', async () => {
    expect(await output(vault)).toEqual([
      'isha, wall-of-force: done',
      'isha sees the ghoul: clear',
      'The ghoul has a way: false',
      'necromancer, fire-bolt: combat.covered',
      'necromancer, disintegrate: done',
      'Areas left: 0',
      'ghoul in 4,2',
      'isha, dimension-door: done',
      'isha in 16,1, lysandre in 15,1',
      'lysandre, cloudkill: done',
      'The cloud, columns 4 to 11',
      'necromancer 35, ghoul 48',
      'necromancer in 13,4',
      'necromancer 35, ghoul 24',
      'The cloud, columns 2 to 9',
    ]);
  });

  it('stolen-turns: stops time, and a field lets no magic in', async () => {
    expect(await output(stolenTurns)).toEqual([
      '-- isha',
      'isha, forcecage: affects nobody',
      '-- lysandre',
      'lysandre, delayed-blast-fireball: affects nobody',
      '-- varro',
      'varro, time-stop: affects varro',
      '-- varro',
      '-- varro',
      'varro, antimagic-field: affects nobody',
      '-- golem',
      'golem, to 8,3: done',
      'golem, to 7,3: combat.blocked',
      '-- isha',
      'isha, fire-bolt: affects nobody',
      'varro: 90',
      '-- lysandre',
      'golem: 92',
      '-- varro',
      'varro, fire-bolt: combat.prevented',
      '-- golem',
      '-- isha',
      'isha, power-word-kill: affects golem',
      'golem: dead',
    ]);
  });

  it('duel: shields, counters, holds a bolt and dispels', async () => {
    expect(await output(duel)).toEqual([
      'varro, reaction for shield: true',
      'varro, choice for shield: spell-slot:1',
      'magic-missile: 0 damage',
      'iris, reaction for counterspell: true',
      'hold-person: countered by iris',
      'Slots of varro: 3/4, 3/3, 2/2',
      'iris, reaction for fire-bolt: true',
      'varro, reaction for shield: no',
      'fire-bolt: 7',
      'dispel-magic: invisibility ends',
      'varro: 23 hit points, 0 effect',
    ]);
  });

  it('fight: shoots, moves closer, then strikes', async () => {
    expect(await output(fight)).toEqual([
      'First: goblin',
      'combat.damaged {"id":"doran","amount":6}',
      'turn.ended {"id":"goblin","round":1,"next":{"id":"doran","round":1}}',
      'Refused: combat.out-of-range',
      'combat.damaged {"id":"goblin","amount":9}',
      'combat.died {"id":"goblin"}',
      'turn.ended {"id":"doran","round":1,"next":{"id":"doran","round":2}}',
      'Doran: 6 hit points',
    ]);
  });
});
