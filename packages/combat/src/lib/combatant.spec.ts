import {
  createCharacter,
  type Creature,
  type Sheet,
} from '@fdw-dnd5/character';
import { conditionsOf, hasCondition, isIncapacitated } from '@fdw-dnd5/effects';
import { createGear, type Weapon } from '@fdw-dnd5/equipment';
import {
  DOWNED,
  addCondition,
  applyEffect,
  combatantOf,
  createCombatant,
  currentArmorClass,
  currentSpeed,
  endEffect,
  exhaust,
  failDeathSave,
  freeHands,
  grantTemporary,
  isDying,
  movementLeft,
  passDeathSave,
  regainHitPoints,
  removeCondition,
  stabilize,
  statusOf,
  takeDamage,
  wield,
  type Combatant,
  type CombatantInput,
} from '../index.js';

const creature: Creature = {
  id: 'mira',
  abilities: {
    strength: 10,
    dexterity: 10,
    constitution: 10,
    intelligence: 10,
    wisdom: 10,
    charisma: 10,
  },
  proficiencyBonus: 2,
  saves: [],
  skills: {},
};
const sword: Weapon = {
  id: 'sword',
  category: 'martial',
  ranged: false,
  damage: '1d8',
  damageType: 'slashing',
  properties: [],
};
const bite: Weapon = { ...sword, id: 'bite', properties: ['natural'] };
const gear = createGear({ weapons: [sword, bite] });
const armed = createGear({ ...gear, shield: { id: 'shield', bonus: 2 } });

const mira = (input: Partial<CombatantInput> = {}): Combatant =>
  createCombatant({
    creature,
    gear,
    hitPoints: 10,
    deathSaves: true,
    ...input,
  });
const names = (combatant: Combatant) =>
  conditionsOf(combatant).map(({ condition }) => condition);

describe('combatantOf', () => {
  const sheet: Sheet = {
    ...createCharacter({
      id: 'borin',
      abilities: { ...creature.abilities, constitution: 14 },
      classes: [{ name: 'fighter', hitDie: 10, level: 2 }],
      hitPointsPerLevel: 1,
    }),
    species: 'dwarf',
    background: null,
    alignment: null,
    tools: [],
    languages: ['common'],
    speed: 35,
    resistances: ['poison'],
    training: { armor: ['heavy'], weapons: ['martial'] },
    feats: [],
    features: [],
    raised: {},
    spellUses: {},
    items: {},
    money: 0,
  };

  it('reads what a fight needs on the sheet', () => {
    const borin = combatantOf(sheet);
    expect(borin).toMatchObject({
      hitPoints: { current: 22, max: 22 },
      deathSaves: { successes: 0, failures: 0, stable: false },
      speed: 35,
      defenses: { resistances: ['poison'], immunities: [] },
      gear: { weapons: [], training: sheet.training },
    });
    expect(borin.creature).toBe(sheet);
  });

  it('has the uses of its free spells, back with a long rest', () => {
    const { resources } = combatantOf({
      ...sheet,
      spellUses: { 'dwarf:light': 2 },
    });
    expect(resources['dwarf:light']).toEqual({
      current: 2,
      max: 2,
      recovers: [{ on: 'long-rest', amount: 'all' }],
    });
  });

  it('takes what the game gives in its place', () => {
    const borin = combatantOf(sheet, {
      gear: { weapons: [sword] },
      wielded: ['sword'],
      hitPoints: 30,
      defenses: { immunities: ['fire'] },
    });
    expect(borin).toMatchObject({
      hitPoints: { max: 30 },
      wielded: ['sword'],
      defenses: { resistances: ['poison'], immunities: ['fire'] },
      gear: { weapons: [sword], training: sheet.training },
    });
  });
});

describe('createCombatant', () => {
  it('has a default for all but the creature and its hit points', () => {
    const combatant = createCombatant({ creature, hitPoints: 7 });
    expect(combatant).toMatchObject({
      hitPoints: { current: 7, max: 7, temporary: 0 },
      deathSaves: null,
      speed: 30,
      attacksPerAction: 1,
      wielded: [],
    });
  });

  it.each<[string, Partial<CombatantInput>]>([
    ['hit points', { hitPoints: 0 }],
    ['speed', { speed: NaN }],
    ['attacks', { attacksPerAction: 0 }],
    ['exhaustion', { exhaustion: -1 }],
    ['dead of exhaustion', { exhaustion: 6 }],
    ['ammunition of bow', { ammunition: { bow: 1.5 } }],
    ['no weapon "axe"', { wielded: ['axe'] }],
    ['not held in hand', { wielded: ['bite'] }],
    ['only 2 hands', { wielded: ['sword', 'sword', 'sword'] }],
    ['only 2 hands', { gear: armed, wielded: ['sword', 'sword'] }],
  ])('refuses: %s', (message, input) => {
    expect(() => mira(input)).toThrow(message);
  });

  it('counts the hands', () => {
    expect(freeHands(mira())).toBe(2);
    expect(freeHands(wield(mira({ gear: armed }), ['sword']))).toBe(0);
  });
});

describe('damage', () => {
  it('takes the temporary hit points first', () => {
    const { hitPoints } = takeDamage(grantTemporary(mira(), 4), 6);
    expect(hitPoints).toEqual({ current: 8, max: 10, temporary: 0 });
    expect(takeDamage(grantTemporary(mira(), 4), 3).hitPoints).toEqual({
      current: 10,
      max: 10,
      temporary: 1,
    });
  });

  it('does not add up temporary hit points', () => {
    const combatant = grantTemporary(grantTemporary(mira(), 5), 3);
    expect(combatant.hitPoints.temporary).toBe(5);
  });

  it('knocks out at 0, and empties the hands', () => {
    const down = takeDamage(mira({ wielded: ['sword'] }), 10);
    expect(down).toMatchObject({ dead: false, wielded: [] });
    expect(names(down)).toEqual(['unconscious', 'prone']);
    expect(isDying(down)).toBe(true);
  });

  it('kills at 0 without death saves', () => {
    expect(takeDamage(mira({ deathSaves: false }), 10).dead).toBe(true);
  });

  it('kills when what is left reaches the maximum', () => {
    expect(takeDamage(mira(), 19).dead).toBe(false);
    expect(takeDamage(mira(), 20).dead).toBe(true);
    expect(takeDamage(takeDamage(mira(), 10), 10).dead).toBe(true);
  });

  it('fails death saves at 0, two for a critical hit', () => {
    const down = takeDamage(mira(), 10);
    const hit = takeDamage(down, 1);
    expect(hit.deathSaves?.failures).toBe(1);
    expect(takeDamage(hit, 1, { critical: true }).dead).toBe(true);
    expect(takeDamage(grantTemporary(down, 5), 5).deathSaves?.failures).toBe(0);
  });

  it('changes nothing for the dead, nor when there is none', () => {
    const dead = takeDamage(mira(), 20);
    expect(takeDamage(dead, 5)).toBe(dead);
    const alive = mira();
    expect(takeDamage(alive, 0)).toBe(alive);
    expect(() => takeDamage(alive, -1)).toThrow('Invalid damage');
  });
});

describe('death saves', () => {
  const down = takeDamage(mira(), 10);

  it('stabilize at the third success', () => {
    const stable = passDeathSave(passDeathSave(passDeathSave(down)));
    expect(stable.deathSaves).toEqual({
      successes: 0,
      failures: 0,
      stable: true,
    });
    expect(isDying(stable)).toBe(false);
    expect(hasCondition(stable, 'unconscious')).toBe(true);
    expect(isDying(takeDamage(stable, 1))).toBe(true);
  });

  it('kill at the third failure', () => {
    const failed = failDeathSave(down, 2);
    expect(failed.dead).toBe(false);
    expect(failDeathSave(failed).dead).toBe(true);
  });

  it('are only for the dying', () => {
    const well = mira();
    expect(stabilize(well)).toBe(well);
  });
});

describe('healing', () => {
  it('stops at the maximum', () => {
    const healed = regainHitPoints(takeDamage(mira(), 3), 8);
    expect(healed.hitPoints.current).toBe(10);
  });

  it('wakes up, still prone, and forgets the death saves', () => {
    const down = failDeathSave(takeDamage(mira(), 10));
    const healed = regainHitPoints(down, 1);
    expect(names(healed)).toEqual(['prone']);
    expect(healed.deathSaves?.failures).toBe(0);
  });

  it('does not end another cause of unconsciousness', () => {
    const asleep = addCondition(mira(), {
      condition: 'unconscious',
      source: 'sleep',
    });
    const healed = regainHitPoints(takeDamage(asleep, 10), 5);
    expect(conditionsOf(healed)).toContainEqual({
      condition: 'unconscious',
      source: 'sleep',
      until: null,
    });
    expect(conditionsOf(healed)).not.toContainEqual(
      expect.objectContaining({ condition: 'unconscious', source: DOWNED }),
    );
  });

  it('does not raise the dead', () => {
    const dead = takeDamage(mira(), 20);
    expect(regainHitPoints(dead, 5)).toBe(dead);
  });
});

describe('the conditions', () => {
  it('replace the same one from the same source only', () => {
    const until = { id: 'orc', round: 2, phase: 'end' } as const;
    let combatant = addCondition(mira(), {
      condition: 'grappled',
      source: 'orc',
    });
    combatant = addCondition(combatant, {
      condition: 'grappled',
      source: 'orc',
      until,
    });
    expect(conditionsOf(combatant)).toEqual([
      { condition: 'grappled', source: 'orc', until },
    ]);
    combatant = addCondition(combatant, {
      condition: 'grappled',
      source: 'ogre',
    });
    expect(conditionsOf(combatant)).toHaveLength(2);
    expect(conditionsOf(removeCondition(combatant, 'grappled', 'orc'))).toEqual(
      [{ condition: 'grappled', source: 'ogre', until: null }],
    );
    expect(names(removeCondition(combatant, 'grappled'))).toEqual([]);
  });

  it('spare the immune', () => {
    const immune = mira({ defenses: { conditions: ['prone'] } });
    expect(addCondition(immune, { condition: 'prone' })).toBe(immune);
    const stone = addCondition(mira(), { condition: 'petrified' });
    expect(addCondition(stone, { condition: 'poisoned' })).toBe(stone);
  });

  it('incapacitate, stop, or neither', () => {
    const stunned = addCondition(mira(), { condition: 'stunned' });
    expect(isIncapacitated(stunned)).toBe(true);
    expect(currentSpeed(stunned)).toBe(30);
    const grappled = addCondition(mira(), { condition: 'grappled' });
    expect(isIncapacitated(grappled)).toBe(false);
    expect(currentSpeed(grappled)).toBe(0);
    expect(movementLeft(grappled)).toBe(0);
  });

  it('take away the Dodge action', () => {
    const dodging = { ...mira(), dodging: true };
    expect(statusOf(dodging).dodging).toBe(true);
    for (const condition of ['stunned', 'grappled'] as const) {
      expect(statusOf(addCondition(dodging, { condition })).dodging).toBe(
        false,
      );
    }
  });

  it('go with the effect that gives them', () => {
    const held = applyEffect(mira(), {
      id: 'hold-person',
      source: 'elf',
      conditions: ['paralyzed', 'poisoned'],
    });
    expect(names(held)).toEqual(['paralyzed', 'poisoned']);
    const cured = removeCondition(held, 'poisoned');
    expect(names(cured)).toEqual(['paralyzed']);
    expect(endEffect(cured, 'hold-person', 'orc')).toBe(cured);
    expect(names(endEffect(cured, 'hold-person', 'elf'))).toEqual([]);
  });

  it('are left out of an effect for the immune', () => {
    const immune = mira({ defenses: { conditions: ['paralyzed'] } });
    const held = applyEffect(immune, {
      id: 'hold-person',
      conditions: ['paralyzed'],
    });
    expect(held.effects).toHaveLength(1);
    expect(names(held)).toEqual([]);
  });

  it('make prone whoever an effect puts to sleep', () => {
    const asleep = applyEffect(mira({ wielded: ['sword'] }), {
      id: 'sleep',
      conditions: ['unconscious'],
    });
    expect(names(asleep)).toEqual(['unconscious', 'prone']);
    expect(asleep.wielded).toEqual([]);
  });
});

describe('the modifiers of the effects', () => {
  const shielded = applyEffect(mira(), {
    id: 'shield-of-faith',
    modifiers: { armorClass: 2, speed: 10 },
  });

  it('change the armor class and the speed', () => {
    expect(currentArmorClass(mira())).toBe(10);
    expect(currentArmorClass(shielded)).toBe(12);
    expect(currentSpeed(shielded)).toBe(40);
  });

  it('do not move who is held', () => {
    const held = addCondition(shielded, { condition: 'grappled' });
    expect(currentSpeed(held)).toBe(0);
  });
});

describe('exhaustion', () => {
  it('slows down, then kills at the sixth level', () => {
    expect(currentSpeed(exhaust(mira(), 2))).toBe(20);
    expect(exhaust(mira(), 5).dead).toBe(false);
    expect(exhaust(mira(), 6)).toMatchObject({
      dead: true,
      hitPoints: { current: 0 },
    });
  });

  it('goes away, not below 0', () => {
    expect(exhaust(mira({ exhaustion: 1 }), -3).exhaustion).toBe(0);
    expect(() => exhaust(mira(), 0.5)).toThrow('Invalid levels');
  });
});
