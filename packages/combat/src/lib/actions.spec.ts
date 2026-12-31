import { abilityCheck, skillCheck, type Creature } from '@fdw-dnd5/character';
import {
  conditionsOf,
  hasCondition,
  scriptedDecisions,
  type Decide,
} from '@fdw-dnd5/effects';
import {
  createGear,
  improvisedWeapon,
  type Mastery,
  type Weapon,
} from '@fdw-dnd5/equipment';
import {
  Pipeline,
  defineOrders,
  replay,
  type IMiddlewareContext,
} from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';
import { createCursor } from '@fdw-tgk/turn';
import {
  COMBAT_EFFECTS,
  Combat,
  KNOCKED_OUT,
  addCondition,
  combatTest,
  createCombatant,
  currentSpeed,
  escapeDifficulty,
  movementLeft,
  regainHitPoints,
  takeDamage,
  type AttackRequest,
  type CombatRefusal,
  type CombatState,
  type Combatant,
  type CombatantInput,
  type ManeuverRequest,
} from '../index.js';

/** The actions of a turn and what the weapons allow, as in the rules. */

type Context = IMiddlewareContext<CombatState, CombatRefusal>;

/** Strength 16, the rest 10: an unarmed strike has a difficulty of 13. */
const creature = (id: string, more: Partial<Creature> = {}): Creature => ({
  id,
  abilities: {
    strength: 16,
    dexterity: 10,
    constitution: 10,
    intelligence: 10,
    wisdom: 10,
    charisma: 10,
  },
  proficiencyBonus: 2,
  saves: [],
  skills: {},
  ...more,
});

const weapon = (id: string, more: Partial<Weapon> = {}): Weapon => ({
  id,
  category: 'martial',
  ranged: false,
  damage: '1d8',
  damageType: 'slashing',
  properties: [],
  ...more,
});
const range = { normal: 20, long: 60 };
const weapons = [
  weapon('sword'),
  weapon('dagger', { properties: ['light', 'thrown'], range }),
  weapon('scimitar', { properties: ['light'], mastery: 'nick' }),
  weapon('greataxe', {
    properties: ['two-handed'],
    mastery: 'cleave',
  }),
  weapon('crossbow', {
    ranged: true,
    properties: ['ammunition', 'loading'],
    range,
  }),
  ...(['graze', 'push', 'sap', 'slow', 'topple', 'vex'] as Mastery[]).map(
    (mastery) => weapon(mastery, { mastery }),
  ),
];
const gear = createGear({
  weapons,
  training: {
    armor: [],
    weapons: ['martial'],
    masteries: weapons.map(({ id }) => id),
  },
});

const fighter = (id: string, input: Partial<CombatantInput> = {}): Combatant =>
  createCombatant({
    creature: creature(id),
    gear,
    hitPoints: 30,
    wielded: ['sword'],
    ammunition: { crossbow: 5 },
    ...input,
  });

/** A fight where it is the turn of the first one. */
function fight(...combatants: Combatant[]): CombatState {
  return {
    turn: createCursor(
      combatants.map(({ creature: { id } }, index) => ({
        id,
        initiative: 20 - index,
      })),
    ),
    events: [],
    combatants: Object.fromEntries(
      combatants.map((combatant) => [combatant.creature.id, combatant]),
    ),
    pending: {
      attack: null,
      test: null,
      damage: null,
      healing: null,
      casting: null,
      aim: null,
      fall: null,
    },
  };
}

const { step } = defineOrders(['step']);

/** Runs `fn` in the middle of the turn of the first one. */
async function play(
  state: CombatState,
  rolls: number[],
  fn: (combat: Combat, ctx: Context) => Promise<void>,
  decide?: Decide,
) {
  const combat = new Combat(loadedRoller(rolls), { decide });
  const pipeline = new Pipeline<CombatState, CombatRefusal>();
  pipeline.use({
    source: 'test',
    order: step,
    middleware: (ctx) => fn(combat, ctx),
  });
  const result = await pipeline.run(state);
  if (result.status === 'failure') throw new Error(result.reason.code);
  expect(replay(state, result.journal)).toEqual(result.value);
  return result.value;
}

/** Plays whole turns: `fn` acts in each of them. */
async function turns(
  state: CombatState,
  count: number,
  rolls: number[],
  fn: (combat: Combat, ctx: Context) => Promise<void> = async () => undefined,
) {
  const combat = new Combat(loadedRoller(rolls));
  combat.turn.actions.use({
    source: 'game',
    order: step,
    middleware: async (ctx) => {
      await fn(combat, ctx);
      await ctx.next();
    },
  });
  for (let turn = 0; turn < count; turn += 1) {
    const result = await combat.turn.run(state);
    if (result.status === 'failure') throw new Error(result.reason.code);
    state = { ...result.value, events: [] };
  }
  return state;
}

const swing: AttackRequest = {
  attacker: 'mira',
  target: 'orc',
  weapon: 'sword',
  distance: 5,
};
const hold: ManeuverRequest = { attacker: 'mira', target: 'orc', distance: 5 };

type Run = { status: string; reason?: CombatRefusal };
const codeOf = (run: Run) => run.reason?.code ?? run.status;
const rejected = (code: string, detail: object) => ({
  status: 'failure',
  reason: { code, detail },
});

const grappled = (combatant: Combatant, source = 'mira', data = {}) =>
  addCondition(combatant, { condition: 'grappled', source, data });

describe('an unarmed strike', () => {
  it('needs no weapon, and hurts for 1 and the strength', async () => {
    const { combatants } = await play(
      fight(fighter('mira', { wielded: [] }), fighter('orc')),
      [5],
      async (combat, ctx) => {
        const run = await combat.attack(ctx, {
          ...swing,
          weapon: 'unarmed-strike',
        });
        expect(run).toMatchObject({
          value: { test: { result: { total: 10 } } },
        });
      },
    );
    expect(combatants['orc'].hitPoints.current).toBe(26);
  });

  it('is not doubled by a critical hit, having no dice', async () => {
    const { combatants } = await play(
      fight(fighter('mira'), fighter('orc')),
      [20],
      async (combat, ctx) => {
        await combat.attack(ctx, { ...swing, weapon: 'unarmed-strike' });
      },
    );
    expect(combatants['orc'].hitPoints.current).toBe(26);
  });

  it('may be a better one in the gear', async () => {
    const monk = createGear({
      weapons: [
        weapon('unarmed-strike', {
          category: 'unarmed',
          damage: '1d6',
          properties: ['natural'],
        }),
      ],
    });
    const { combatants } = await play(
      fight(fighter('mira', { gear: monk, wielded: [] }), fighter('orc')),
      [15, 6],
      async (combat, ctx) => {
        await combat.attack(ctx, { ...swing, weapon: 'unarmed-strike' });
      },
    );
    expect(combatants['orc'].hitPoints.current).toBe(21);
  });
});

describe('an improvised weapon', () => {
  it('is thrown without proficiency, and leaves the hand', async () => {
    const chair = improvisedWeapon('chair', 'bludgeoning');
    const armed = createGear({ ...gear, weapons: [chair] });
    const { combatants } = await play(
      fight(
        fighter('mira', { gear: armed, wielded: ['chair'] }),
        fighter('orc'),
      ),
      [10, 4],
      async (combat, ctx) => {
        const run = await combat.attack(ctx, {
          ...swing,
          weapon: 'chair',
          distance: 20,
        });
        expect(run).toMatchObject({
          value: { test: { result: { total: 13 } } },
        });
      },
    );
    expect(combatants['mira'].wielded).toEqual([]);
    expect(combatants['orc'].hitPoints.current).toBe(23);
  });
});

describe('a grapple', () => {
  it('holds a target that fails its save, with a hand', async () => {
    const { combatants } = await play(
      fight(fighter('mira'), fighter('orc')),
      [9],
      async (combat, ctx) => {
        const run = await combat.grapple(ctx, hold);
        // The better save of the orc: strength.
        expect(run).toMatchObject({
          value: {
            ability: 'strength',
            difficulty: 13,
            result: { total: 12, success: false },
          },
        });
      },
    );
    const [effect] = combatants['orc'].effects;
    expect(effect).toMatchObject({
      id: 'grappled',
      source: 'mira',
      data: { difficulty: 13, hand: true },
    });
    expect(currentSpeed(combatants['orc'])).toBe(0);
    expect(combatants['mira'].budget.action).toBe(false);
  });

  it('is avoided by a save, with the ability that the target chooses', async () => {
    const nimble = creature('orc', { saves: ['dexterity'] });
    await play(
      fight(fighter('mira'), fighter('orc', { creature: nimble })),
      [11, 13],
      async (combat, ctx) => {
        const chosen = await combat.grapple(ctx, {
          ...hold,
          save: 'dexterity',
        });
        expect(chosen).toMatchObject({
          value: { ability: 'dexterity', result: { success: true } },
        });
        const better = await combat.grapple(ctx, { ...hold, cost: null });
        expect(better).toMatchObject({ value: { ability: 'strength' } });
        expect(ctx.value.combatants['orc'].effects).toEqual([]);
      },
    );
  });

  it('takes the dexterity of who is better at it', async () => {
    const abilities = { ...creature('orc').abilities, strength: 8 };
    await play(
      fight(
        fighter('mira'),
        fighter('orc', { creature: creature('orc', { abilities }) }),
      ),
      [20],
      async (combat, ctx) => {
        expect(await combat.grapple(ctx, hold)).toMatchObject({
          value: { ability: 'dexterity' },
        });
      },
    );
  });

  it('is refused out of reach, without a hand, or on the dead', async () => {
    const dead = { ...fighter('bo'), dead: true };
    await play(
      fight(
        fighter('mira', { wielded: ['sword', 'dagger'] }),
        fighter('orc'),
        dead,
      ),
      [],
      async (combat, ctx) => {
        const before = ctx.value;
        expect(await combat.grapple(ctx, hold)).toMatchObject(
          rejected('combat.no-free-hand', { weapon: 'unarmed-strike' }),
        );
        const shove = { ...hold, effect: 'push' } as const;
        expect(
          await combat.shove(ctx, { ...shove, distance: 10 }),
        ).toMatchObject(
          rejected('combat.out-of-range', { distance: 10, max: 5 }),
        );
        expect(
          await combat.shove(ctx, { ...shove, target: 'bo' }),
        ).toMatchObject(rejected('combat.dead', { id: 'bo' }));
        expect(ctx.value).toEqual(before);
      },
    );
  });

  it('keeps the hand busy', async () => {
    const held = grappled(fighter('orc'), 'mira', {
      difficulty: 13,
      hand: true,
    });
    await play(
      fight(fighter('mira', { wielded: ['greataxe'] }), held),
      [],
      async (combat, ctx) => {
        const axe = { ...swing, weapon: 'greataxe' };
        expect(codeOf(await combat.attack(ctx, axe))).toBe(
          'combat.no-free-hand',
        );
        combat.release(ctx, 'mira', 'orc');
        expect(ctx.value.combatants['orc'].effects).toEqual([]);
        // There is nothing left to let go of.
        const { value } = ctx;
        combat.release(ctx, 'mira', 'orc');
        expect(ctx.value).toBe(value);
      },
    );
  });

  it('is escaped with the better skill, or the one given', async () => {
    const orc = fighter('orc', {
      creature: creature('orc', { skills: { acrobatics: 'expert' } }),
    });
    const state = fight(grappled(orc), fighter('mira'));
    const { combatants } = await play(state, [8, 9], async (combat, ctx) => {
      const first = await combat.escape(ctx, 'orc', { skill: 'athletics' });
      expect(first).toMatchObject({
        value: { skill: 'athletics', difficulty: 13, result: { total: 11 } },
      });
      expect(codeOf(await combat.escape(ctx, 'orc'))).toBe('combat.spent');
      const second = await combat.escape(ctx, 'orc', { cost: 'bonusAction' });
      expect(second).toMatchObject({
        value: { skill: 'acrobatics', result: { total: 13, success: true } },
      });
      expect(await combat.escape(ctx, 'orc')).toMatchObject(
        rejected('combat.not-grappled', { id: 'orc' }),
      );
    });
    expect(combatants['orc'].effects).toEqual([]);
  });

  it('is escaped from one grappler, against its own difficulty', async () => {
    const orc = grappled(grappled(fighter('orc')), 'kraken', {
      difficulty: 17,
    });
    const { combatants } = await play(
      fight(orc, fighter('mira')),
      [14],
      async (combat, ctx) => {
        const run = await combat.escape(ctx, 'orc', { grappler: 'kraken' });
        expect(run).toMatchObject({ value: { difficulty: 17 } });
      },
    );
    expect(conditionsOf(combatants['orc'])).toMatchObject([{ source: 'mira' }]);
  });

  it('needs a difficulty, from its effect or from its grappler', () => {
    const { effects } = grappled(fighter('orc'), 'net');
    expect(() => escapeDifficulty(fight(fighter('mira')), effects[0])).toThrow(
      'no difficulty to escape',
    );
    expect(() =>
      escapeDifficulty(fight(fighter('mira')), { ...effects[0], source: null }),
    ).toThrow('no difficulty to escape');
  });

  it('ends when the grappler falls, for all whom it holds', async () => {
    const state = fight(
      fighter('mira', { hitPoints: 5, deathSaves: true }),
      grappled(fighter('orc')),
      grappled(grappled(fighter('bo')), 'orc'),
    );
    const { combatants } = await play(state, [], async (combat, ctx) => {
      combat.change(ctx, 'mira', (mira) => takeDamage(mira, 5));
    });
    expect(combatants['orc'].effects).toEqual([]);
    expect(conditionsOf(combatants['bo'])).toMatchObject([{ source: 'orc' }]);
  });

  it('makes a move cost more when dragging', async () => {
    const state = fight(fighter('mira'), grappled(fighter('orc')));
    const { combatants } = await play(state, [], async (combat, ctx) => {
      await combat.move(ctx, 'mira', 10, { dragging: 'orc' });
      expect(
        await combat.move(ctx, 'orc', 0, { dragging: 'mira' }),
      ).toMatchObject(rejected('combat.not-grappled', { id: 'mira' }));
    });
    expect(movementLeft(combatants['mira'])).toBe(10);
  });
});

describe('a shove', () => {
  it('makes prone, or pushes, in place of the attacks of an action', async () => {
    const { combatants, events } = await play(
      fight(fighter('mira', { attacksPerAction: 3 }), fighter('orc')),
      [2, 2, 18],
      async (combat, ctx) => {
        await combat.shove(ctx, { ...hold, effect: 'prone' });
        await combat.shove(ctx, { ...hold, effect: 'push' });
        await combat.shove(ctx, { ...hold, effect: 'push' });
        expect(
          codeOf(await combat.shove(ctx, { ...hold, effect: 'push' })),
        ).toBe('combat.spent');
      },
    );
    expect(hasCondition(combatants['orc'], 'prone')).toBe(true);
    expect(events).toEqual([
      { name: 'combat.pushed', data: { id: 'orc', by: 'mira', feet: 5 } },
    ]);
  });

  it('is not for the charmer', async () => {
    const mira = addCondition(fighter('mira'), {
      condition: 'charmed',
      source: 'orc',
    });
    await play(fight(mira, fighter('orc')), [], async (combat, ctx) => {
      const run = await combat.shove(ctx, { ...hold, effect: 'prone' });
      expect(run).toMatchObject(rejected('combat.charmed', { by: 'orc' }));
    });
  });
});

describe('two light weapons', () => {
  const extra = 'light';

  it('give one more attack, without the ability', async () => {
    const mira = fighter('mira', { wielded: ['dagger', 'scimitar'] });
    const { combatants } = await play(
      fight(mira, fighter('orc')),
      [15, 4, 15, 4],
      async (combat, ctx) => {
        const first = { ...swing, weapon: 'scimitar' };
        const second = { ...swing, weapon: 'dagger', extra } as const;
        expect(await combat.attack(ctx, second)).toMatchObject(
          rejected('combat.no-extra', { extra }),
        );
        await combat.attack(ctx, first);
        expect(ctx.value.combatants['orc'].hitPoints.current).toBe(23);
        // Another weapon than the first one.
        expect(codeOf(await combat.attack(ctx, { ...first, extra }))).toBe(
          'combat.no-extra',
        );
        expect(codeOf(await combat.attack(ctx, second))).toBe('success');
        expect(codeOf(await combat.attack(ctx, second))).toBe(
          'combat.no-extra',
        );
      },
    );
    expect(combatants['orc'].hitPoints.current).toBe(19);
    expect(combatants['mira'].budget.bonusAction).toBe(false);
  });

  it('must both be light', async () => {
    await play(
      fight(fighter('mira', { wielded: ['dagger', 'sword'] }), fighter('orc')),
      [2, 2],
      async (combat, ctx) => {
        await combat.attack(ctx, { ...swing, weapon: 'dagger' });
        expect(codeOf(await combat.attack(ctx, { ...swing, extra }))).toBe(
          'combat.no-extra',
        );
      },
    );
  });

  it.each([
    ['in both hands', ['dagger', 'dagger'], 5],
    ['the first one thrown', ['dagger', 'dagger'], 20],
  ])('may be of one kind: %s', async (_, wielded, distance) => {
    await play(
      fight(fighter('mira', { wielded }), fighter('orc')),
      [2, 2],
      async (combat, ctx) => {
        const dagger = { ...swing, weapon: 'dagger', distance };
        await combat.attack(ctx, dagger);
        expect(codeOf(await combat.attack(ctx, { ...dagger, extra }))).toBe(
          'success',
        );
      },
    );
  });

  it('cost no bonus action with the Nick mastery, unless it is declined', async () => {
    const state = fight(
      fighter('mira', { wielded: ['dagger', 'scimitar'] }),
      fighter('orc'),
    );
    for (const mastery of [undefined, false]) {
      const { combatants } = await play(state, [2, 2], async (combat, ctx) => {
        await combat.attack(ctx, { ...swing, weapon: 'dagger' });
        const nick = { ...swing, weapon: 'scimitar', extra, mastery } as const;
        expect(codeOf(await combat.attack(ctx, nick))).toBe('success');
      });
      expect(combatants['mira'].budget.bonusAction).toBe(mastery !== false);
    }
  });
});

describe('the ammunition', () => {
  it('is shared by the weapons that shoot the same', async () => {
    const bow = (id: string) =>
      weapon(id, {
        ranged: true,
        properties: ['ammunition'],
        range,
        ammunition: 'arrow',
      });
    const mira = fighter('mira', {
      gear: { ...gear, weapons: [bow('shortbow'), bow('longbow')] },
      wielded: ['shortbow'],
      ammunition: { arrow: 1, longbow: 9 },
      attacksPerAction: 2,
    });
    const shot = { ...swing, weapon: 'shortbow', distance: 15 };
    await play(fight(mira, fighter('orc')), [2], async (combat, ctx) => {
      await combat.attack(ctx, shot);
      expect(ctx.value.combatants['mira'].ammunition).toMatchObject({
        arrow: 0,
      });
      combat.change(ctx, 'mira', (value) => ({
        ...value,
        wielded: ['longbow'],
      }));
      expect(
        await combat.attack(ctx, { ...shot, weapon: 'longbow' }),
      ).toMatchObject(rejected('combat.no-ammunition', { weapon: 'longbow' }));
    });
  });
});

describe('a shield', () => {
  const shield = { id: 'shield', bonus: 2 };

  it('takes an action to put on, then to put down', async () => {
    const { combatants } = await play(
      fight(fighter('mira'), fighter('orc')),
      [],
      async (combat, ctx) => {
        expect(codeOf(await combat.changeShield(ctx, 'mira', shield))).toBe(
          'success',
        );
        expect(ctx.value.combatants['mira'].gear.shield).toEqual(shield);
        expect(await combat.changeShield(ctx, 'mira', null)).toMatchObject(
          rejected('combat.spent', { cost: 'action' }),
        );
        combat.change(ctx, 'mira', (value) => ({
          ...value,
          budget: { ...value.budget, action: true },
        }));
        await combat.changeShield(ctx, 'mira', null);
      },
    );
    expect(combatants['mira'].gear.shield).toBeNull();
    expect(combatants['mira'].budget.action).toBe(false);
  });

  it('needs a free hand, and is worn one at a time', async () => {
    const full = fighter('mira', { wielded: ['sword', 'dagger'] });
    await play(fight(full, fighter('orc')), [], async (combat, ctx) => {
      expect(await combat.changeShield(ctx, 'mira', shield)).toMatchObject(
        rejected('combat.no-free-hand', { weapon: 'shield' }),
      );
      expect(await combat.changeShield(ctx, 'mira', null)).toMatchObject(
        rejected('combat.shield', { id: 'mira' }),
      );
      // Refused: the action is still there.
      expect(ctx.value.combatants['mira'].budget.action).toBe(true);
    });
    const worn = fighter('mira', { gear: { ...gear, shield } });
    await play(fight(worn, fighter('orc')), [], async (combat, ctx) => {
      expect(await combat.changeShield(ctx, 'mira', shield)).toMatchObject(
        rejected('combat.shield', { id: 'mira' }),
      );
    });
  });
});

describe('a loading weapon', () => {
  it('fires once with an action, whatever the attacks', async () => {
    const mira = fighter('mira', {
      wielded: ['crossbow'],
      attacksPerAction: 2,
    });
    const bolt = { ...swing, weapon: 'crossbow', distance: 15 };
    const { combatants } = await play(
      fight(mira, fighter('orc')),
      [2, 2, 2],
      async (combat, ctx) => {
        await combat.attack(ctx, bolt);
        expect(await combat.attack(ctx, bolt)).toMatchObject(
          rejected('combat.loading', { weapon: 'crossbow' }),
        );
        // Another action, another bolt.
        const bonus = { ...bolt, cost: 'bonusAction' } as const;
        expect(codeOf(await combat.attack(ctx, bonus))).toBe('success');
        await combat.attack(ctx, { ...swing, weapon: 'unarmed-strike' });
      },
    );
    expect(combatants['mira'].ammunition['crossbow']).toBe(3);
    expect(combatants['mira'].budget.attacks).toBe(0);
  });

  it('fires again with a second Attack action', async () => {
    const mira = fighter('mira', { wielded: ['crossbow'] });
    const bolt = { ...swing, weapon: 'crossbow', distance: 15 };
    await play(fight(mira, fighter('orc')), [2, 2], async (combat, ctx) => {
      await combat.attack(ctx, bolt);
      // Action Surge.
      combat.change(ctx, 'mira', (value) => ({
        ...value,
        budget: { ...value.budget, action: true },
      }));
      expect(codeOf(await combat.attack(ctx, bolt))).toBe('success');
    });
  });
});

describe('a mastery', () => {
  /** An attack of mira, with the weapon named after its mastery. */
  async function strike(
    mastery: string,
    rolls: number[],
    {
      request = {},
      orc = fighter('orc'),
    }: {
      request?: Partial<AttackRequest>;
      orc?: Combatant;
    } = {},
  ) {
    const mira = fighter('mira', { wielded: [mastery] });
    return play(fight(mira, orc), rolls, async (combat, ctx) => {
      const run = await combat.attack(ctx, {
        ...swing,
        weapon: mastery,
        ...request,
      });
      expect(codeOf(run)).toBe('success');
    });
  }

  it('grazes on a miss, for the ability alone', async () => {
    const { combatants, events } = await strike('graze', [2]);
    expect(combatants['orc'].hitPoints.current).toBe(27);
    expect(events).toEqual([
      { name: 'combat.damaged', data: { id: 'orc', amount: 3 } },
    ]);
    const hit = await strike('graze', [15, 4]);
    expect(hit.combatants['orc'].hitPoints.current).toBe(23);
    const weak = await strike('graze', [2], { request: { ability: 'wisdom' } });
    expect(weak.combatants['orc'].hitPoints.current).toBe(30);
  });

  it('grazes without what raises the damage', async () => {
    const mira = fighter('mira', {
      wielded: ['graze'],
      effects: [],
    });
    const { combatants } = await play(
      fight(mira, fighter('orc')),
      [2, 15, 4],
      async (combat, ctx) => {
        combat.register({
          id: 'rage',
          onDamageDealt: {
            apply: (damage) =>
              damage.update((draft) => {
                draft.parts[0].bonuses.push({ label: 'rage', value: 2 });
              }),
          },
        });
        combat.apply(ctx, 'mira', { id: 'rage' });
        const graze = { ...swing, weapon: 'graze', cost: null };
        await combat.attack(ctx, graze);
        expect(ctx.value.combatants['orc'].hitPoints.current).toBe(27);
        await combat.attack(ctx, graze);
      },
    );
    expect(combatants['orc'].hitPoints.current).toBe(18);
  });

  it('pushes 10 feet away', async () => {
    const { events } = await strike('push', [15, 4]);
    expect(events).toContainEqual({
      name: 'combat.pushed',
      data: { id: 'orc', by: 'mira', feet: 10 },
    });
  });

  it('is left aside when declined, unknown, or on the dead', async () => {
    const declined = await strike('push', [15, 4], {
      request: { mastery: false },
    });
    expect(declined.events).toHaveLength(1);
    const killed = await strike('push', [15, 4], {
      orc: fighter('orc', { hitPoints: 1 }),
    });
    expect(killed.events.map(({ name }) => name)).toEqual([
      'combat.damaged',
      'combat.died',
    ]);
  });

  it('saps the next attack only, until the next turn', async () => {
    const { combatants } = await strike('sap', [15, 4]);
    expect(combatants['orc'].effects).toMatchObject([
      {
        id: COMBAT_EFFECTS.sap,
        until: { id: 'mira', round: 2, phase: 'start' },
      },
    ]);
    const after = await play(
      fight(combatants['orc'], fighter('bo')),
      [12, 3, 12],
      async (combat, ctx) => {
        const back = { ...swing, attacker: 'orc', target: 'bo', cost: null };
        expect(await combat.attack(ctx, back)).toMatchObject({
          value: { test: { disadvantage: ['mastery:sap'], rolls: [12, 3] } },
        });
        combat.change(ctx, 'bo', (bo) => ({
          ...bo,
          creature: creature('bo', {
            abilities: { ...bo.creature.abilities, dexterity: 30 },
          }),
        }));
        expect(await combat.attack(ctx, back)).toMatchObject({
          value: { test: { disadvantage: [] } },
        });
      },
    );
    expect(after.combatants['orc'].effects).toEqual([]);
  });

  it('slows by 10 feet, whatever the hits, if it hurts', async () => {
    const orc = fighter('orc');
    const state = fight(
      fighter('mira', { wielded: ['slow'] }),
      orc,
      fighter('bo', { wielded: ['slow'] }),
    );
    const { combatants } = await play(
      state,
      [15, 4, 15, 4],
      async (combat, ctx) => {
        const slow = { ...swing, weapon: 'slow', cost: null };
        await combat.attack(ctx, slow);
        await combat.attack(ctx, { ...slow, attacker: 'bo' });
      },
    );
    expect(currentSpeed(combatants['orc'])).toBe(20);
    // Bo plays later in this round: its slow ends then.
    expect(combatants['orc'].effects).toMatchObject([
      { until: { id: 'mira', round: 2 } },
      { until: { id: 'bo', round: 1 } },
    ]);

    const immune = fighter('orc', { defenses: { immunities: ['slashing'] } });
    for (const mastery of ['slow', 'vex']) {
      const unhurt = await strike(mastery, [15, 4], { orc: immune });
      expect(unhurt.combatants['orc'].effects).toEqual([]);
    }
  });

  it('topples who fails a constitution save', async () => {
    const down = await strike('topple', [15, 4, 12]);
    expect(hasCondition(down.combatants['orc'], 'prone')).toBe(true);
    const up = await strike('topple', [15, 4, 13]);
    expect(hasCondition(up.combatants['orc'], 'prone')).toBe(false);
    // Already down: no save.
    await strike('topple', [15, 15, 4], {
      orc: addCondition(fighter('orc'), { condition: 'prone' }),
    });
  });

  it('vexes: advantage on the next attack against this target', async () => {
    const state = fight(
      fighter('mira', { wielded: ['vex'] }),
      fighter('orc'),
      fighter('bo'),
    );
    const { combatants } = await play(
      state,
      [15, 4, 2, 2, 2, 3],
      async (combat, ctx) => {
        const vex = { ...swing, weapon: 'vex', cost: null };
        const advantage = async (request: Partial<AttackRequest>) => {
          const run = await combat.attack(ctx, { ...vex, ...request });
          return run.status === 'success' && run.value.test?.advantage;
        };
        expect(await advantage({})).toEqual([]);
        expect(ctx.value.combatants['orc'].effects[0].until).toEqual({
          id: 'mira',
          round: 2,
          phase: 'end',
        });
        expect(await advantage({ target: 'bo' })).toEqual([]);
        const bo = { attacker: 'bo', weapon: 'sword' };
        expect(await advantage(bo)).toEqual([]);
        expect(await advantage({})).toEqual(['mastery:vex']);
      },
    );
    expect(combatants['orc'].effects).toEqual([]);
  });

  it('cleaves a second creature, once per turn', async () => {
    const state = fight(
      fighter('mira', { wielded: ['greataxe'], attacksPerAction: 2 }),
      fighter('orc'),
      fighter('bo'),
    );
    const axe = { ...swing, weapon: 'greataxe' };
    const cleave = { ...axe, target: 'bo', extra: 'cleave' } as const;
    const none = rejected('combat.no-extra', { extra: 'cleave' });
    const after = await play(
      state,
      [15, 4, 15, 4, 15, 4],
      async (combat, ctx) => {
        expect(await combat.attack(ctx, cleave)).toMatchObject(none);
        await combat.attack(ctx, axe);
        // Not the same creature, nor another weapon.
        expect(
          await combat.attack(ctx, { ...cleave, target: 'orc' }),
        ).toMatchObject(none);
        expect(
          await combat.attack(ctx, { ...cleave, weapon: 'unarmed-strike' }),
        ).toMatchObject(none);
        expect(codeOf(await combat.attack(ctx, cleave))).toBe('success');
        // The dice alone.
        expect(ctx.value.combatants['bo'].hitPoints.current).toBe(26);
        await combat.attack(ctx, axe);
        expect(await combat.attack(ctx, cleave)).toMatchObject(none);
      },
    );
    expect(after.combatants['mira'].budget.bonusAction).toBe(true);
    // Forgotten as soon as another turn starts.
    const turn = { ...after.turn, current: 'orc' };
    const next = await turns({ ...after, turn, events: [] }, 1, []);
    const { budget } = next.combatants['mira'];
    expect(budget.cleave).toBeNull();
  });

  it('does not cleave with a thrown weapon', async () => {
    const thrown = createGear({
      ...gear,
      weapons: [
        weapon('axe', { properties: ['thrown'], range, mastery: 'cleave' }),
      ],
      training: { ...gear.training, masteries: ['axe'] },
    });
    const mira = fighter('mira', { gear: thrown, wielded: ['axe'] });
    const { combatants } = await play(
      fight(mira, fighter('orc')),
      [15, 4],
      async (combat, ctx) => {
        await combat.attack(ctx, { ...swing, weapon: 'axe', distance: 20 });
      },
    );
    expect(combatants['mira'].budget.cleave).toBeNull();
  });
});

describe('knocking out', () => {
  const orc = fighter('orc', { hitPoints: 5 });

  it('leaves the target unconscious at 1 hit point', async () => {
    const { combatants, events } = await play(
      fight(fighter('mira'), orc),
      [15, 8],
      async (combat, ctx) => {
        await combat.attack(ctx, { ...swing, knockOut: true });
      },
    );
    const out = combatants['orc'];
    expect(out.dead).toBe(false);
    expect(out.hitPoints.current).toBe(1);
    expect(conditionsOf(out)).toMatchObject([
      { condition: 'unconscious', source: KNOCKED_OUT },
      { condition: 'prone' },
    ]);
    expect(events.map(({ name }) => name)).toEqual([
      'combat.damaged',
      'combat.knocked-out',
    ]);
    // Any healing wakes it up.
    expect(hasCondition(regainHitPoints(out, 1), 'unconscious')).toBe(false);
  });

  it('only hurts when hit points are left', () => {
    const hurt = takeDamage(orc, 4, { knockOut: true });
    expect(hurt).toMatchObject({ hitPoints: { current: 1 }, effects: [] });
  });

  it('does nothing for who is already at 0', () => {
    const dying = takeDamage(
      fighter('orc', { hitPoints: 5, deathSaves: true }),
      5,
    );
    expect(takeDamage(dying, 1, { knockOut: true }).deathSaves?.failures).toBe(
      1,
    );
  });

  it('ends with a short rest, or with first aid', async () => {
    const out = takeDamage(orc, 5, { knockOut: true });
    const { combatants } = await play(
      fight(fighter('mira'), out),
      [9, 10],
      async (combat, ctx) => {
        await combat.firstAid(ctx, 'mira', 'orc');
        expect(hasCondition(ctx.value.combatants['orc'], 'unconscious')).toBe(
          true,
        );
        await combat.firstAid(ctx, 'mira', 'orc', { cost: 'bonusAction' });
      },
    );
    expect(hasCondition(combatants['orc'], 'unconscious')).toBe(false);
    const rested = await play(fight(out), [], async (combat, ctx) => {
      combat.endOn(ctx, 'orc', 'short-rest');
    });
    expect(hasCondition(rested.combatants['orc'], 'unconscious')).toBe(false);
  });

  it('takes a melee attack', async () => {
    const mira = fighter('mira', { wielded: ['crossbow', 'dagger'] });
    await play(fight(mira, orc), [], async (combat, ctx) => {
      for (const id of ['crossbow', 'dagger']) {
        const shot = { ...swing, weapon: id, distance: 15, knockOut: true };
        expect(await combat.attack(ctx, shot)).toMatchObject(
          rejected('combat.not-melee', { weapon: id }),
        );
      }
    });
  });

  it('stabilizes the dying with first aid too', async () => {
    const dying = takeDamage(
      fighter('orc', { hitPoints: 5, deathSaves: true }),
      5,
    );
    const { combatants } = await play(
      fight(fighter('mira'), dying),
      [10],
      async (combat, ctx) => {
        await combat.firstAid(ctx, 'mira', 'orc');
      },
    );
    expect(combatants['orc'].deathSaves?.stable).toBe(true);
  });
});

describe('an opportunity attack', () => {
  const yes: Decide = () => true as never;
  const threats = [{ attacker: 'orc', weapon: 'sword' }];

  it('is offered, and takes the reaction', async () => {
    const asked: unknown[] = [];
    const { combatants } = await play(
      fight(fighter('mira'), fighter('orc')),
      [15, 4],
      async (combat, ctx) => {
        const made = await combat.leaveReach(ctx, 'mira', threats);
        expect(made).toMatchObject([{ damage: { result: { total: 7 } } }]);
        expect(await combat.leaveReach(ctx, 'mira', threats)).toEqual([]);
      },
      (kind, question) => {
        asked.push(kind, question);
        return true as never;
      },
    );
    expect(asked).toEqual([
      'reaction',
      { creature: 'orc', source: 'opportunity-attack', target: 'mira' },
    ]);
    expect(combatants['orc'].budget).toMatchObject({
      action: true,
      reaction: false,
    });
  });

  it('is an unarmed strike by default, and may be declined', async () => {
    const answers = scriptedDecisions([
      { kind: 'reaction', answer: null },
      { kind: 'reaction', answer: true },
    ]);
    const { combatants } = await play(
      fight(fighter('mira'), fighter('orc')),
      [15],
      async (combat, ctx) => {
        const bare = [{ attacker: 'orc' }];
        expect(await combat.leaveReach(ctx, 'mira', bare)).toEqual([]);
        expect(await combat.leaveReach(ctx, 'mira', bare)).toHaveLength(1);
      },
      answers,
    );
    expect(combatants['mira'].hitPoints.current).toBe(26);
  });

  it('is not provoked after a Disengage, until the end of the turn', async () => {
    const state = await turns(
      fight(fighter('mira'), fighter('orc')),
      1,
      [],
      async (combat, ctx) => {
        await combat.disengage(ctx, 'mira');
        const loud = new Combat(loadedRoller([]), { decide: yes });
        expect(await loud.leaveReach(ctx, 'mira', threats)).toEqual([]);
      },
    );
    expect(state.combatants['mira'].effects).toEqual([]);
  });

  const condition = (
    id: string,
    name: 'blinded' | 'invisible' | 'grappled' | 'charmed' | 'stunned',
  ) => addCondition(fighter(id), { condition: name, source: 'mira' });

  it.each<[string, Combatant, Combatant, object]>([
    ['a blinded watcher', fighter('mira'), condition('orc', 'blinded'), {}],
    ['a stunned one', fighter('mira'), condition('orc', 'stunned'), {}],
    ['one charmed by it', fighter('mira'), condition('orc', 'charmed'), {}],
    ['the invisible', condition('mira', 'invisible'), fighter('orc'), {}],
    ['who cannot move', condition('mira', 'grappled'), fighter('orc'), {}],
    ['the dead', { ...fighter('mira'), dead: true }, fighter('orc'), {}],
    ['from too far', fighter('mira'), fighter('orc'), { distance: 10 }],
    ['with a bow', fighter('mira'), fighter('orc'), { weapon: 'crossbow' }],
  ])('is not offered: %s', async (_, mira, orc, threat) => {
    await play(
      fight(mira, orc),
      [],
      async (combat, ctx) => {
        const seen = [{ ...threats[0], ...threat }];
        expect(await combat.leaveReach(ctx, 'mira', seen)).toEqual([]);
      },
      scriptedDecisions([]),
    );
  });

  it('costs nothing when it cannot be made', async () => {
    const { combatants } = await play(
      fight(fighter('mira'), fighter('orc', { wielded: [] })),
      [],
      async (combat, ctx) => {
        expect(await combat.leaveReach(ctx, 'mira', threats)).toEqual([]);
      },
      yes,
    );
    expect(combatants['orc'].budget.reaction).toBe(true);
  });

  it('stops once the creature falls', async () => {
    const mira = fighter('mira', { hitPoints: 1, deathSaves: true });
    await play(
      fight(mira, fighter('orc'), fighter('bo')),
      [15, 4],
      async (combat, ctx) => {
        const both = [...threats, { attacker: 'bo', weapon: 'sword' }];
        expect(await combat.leaveReach(ctx, 'mira', both)).toHaveLength(1);
      },
      yes,
    );
  });
});

describe('the Help action', () => {
  it('gives advantage to the next attack of an ally', async () => {
    const state = fight(fighter('mira'), fighter('orc'), fighter('bo'));
    const { combatants } = await play(
      state,
      [2, 2, 3, 2],
      async (combat, ctx) => {
        await combat.help(ctx, 'mira', { target: 'orc', allies: ['bo'] });
        const advantage = async (attacker: string) => {
          const free = { ...swing, attacker, cost: null };
          const run = await combat.attack(ctx, free);
          return run.status === 'success' && run.value.test?.advantage;
        };
        expect(await advantage('mira')).toEqual([]);
        expect(await advantage('bo')).toEqual(['help-attack']);
        expect(await advantage('bo')).toEqual([]);
      },
    );
    expect(combatants['mira'].budget.action).toBe(false);
  });

  it('gives advantage to the next check with a skill it knows', async () => {
    const mira = fighter('mira', {
      creature: creature('mira', { skills: { stealth: 'proficient' } }),
    });
    await play(
      fight(mira, fighter('bo')),
      [2, 2, 3, 2],
      async (combat, ctx) => {
        expect(
          await combat.help(ctx, 'mira', { ally: 'bo', skill: 'arcana' }),
        ).toMatchObject(rejected('combat.untrained', { skill: 'arcana' }));
        await combat.help(ctx, 'mira', { ally: 'bo', skill: 'stealth' });
        const check = async (skill: 'stealth' | 'arcana') => {
          const bo = ctx.value.combatants['bo'];
          const test = combatTest(bo, skillCheck(bo.creature, skill));
          const run = await combat.test(ctx, test);
          return run.status === 'success' && run.value.advantage;
        };
        expect(await check('arcana')).toEqual([]);
        expect(await check('stealth')).toEqual(['help-check']);
        expect(await check('stealth')).toEqual([]);
      },
    );
  });

  it('is lost at the next turn of the helper', async () => {
    const state = fight(fighter('mira'), fighter('orc'));
    const helped = await turns(state, 1, [], async (combat, ctx) => {
      await combat.help(ctx, 'mira', { target: 'orc', allies: ['bo'] });
    });
    expect(helped.combatants['orc'].effects).toHaveLength(1);
    const later = await turns(helped, 2, []);
    expect(later.combatants['orc'].effects).toEqual([]);
  });

  it('leaves alone a test of someone out of the fight', async () => {
    await play(fight(fighter('mira')), [10], async (combat, ctx) => {
      const { creature: sheet } = fighter('ghost');
      const ghost = combatTest(fighter('ghost'), abilityCheck(sheet, 'wisdom'));
      expect(codeOf(await combat.test(ctx, ghost))).toBe('success');
    });
  });
});

describe('hiding', () => {
  it('makes invisible until an attack, against 15', async () => {
    const { combatants } = await play(
      fight(fighter('mira'), fighter('orc')),
      [14, 15, 2, 3],
      async (combat, ctx) => {
        await combat.hide(ctx, 'mira');
        expect(ctx.value.combatants['mira'].effects).toEqual([]);
        await combat.hide(ctx, 'mira', { cost: 'bonusAction' });
        expect(ctx.value.combatants['mira'].effects).toMatchObject([
          { id: 'hidden', conditions: ['invisible'], data: { difficulty: 15 } },
        ]);
        const run = await combat.attack(ctx, { ...swing, cost: null });
        expect(run).toMatchObject({
          value: { test: { advantage: ['invisible'] } },
        });
      },
    );
    expect(combatants['mira'].effects).toEqual([]);
  });

  it('may succeed without a roll', async () => {
    const { combatants } = await play(
      fight(fighter('mira')),
      [],
      async (combat, ctx) => {
        const situation = { automatic: 'success' } as const;
        await combat.hide(ctx, 'mira', { situation });
      },
    );
    expect(combatants['mira'].effects[0].data).toEqual({ difficulty: 15 });
  });

  it('ends when a search finds it', async () => {
    const state = fight(fighter('orc'), fighter('mira'));
    const { combatants } = await play(
      state,
      [18, 17, 20, 18],
      async (combat, ctx) => {
        combat.apply(ctx, 'mira', {
          id: 'hidden',
          conditions: ['invisible'],
          data: { difficulty: 18 },
        });
        const search = async (
          skill: 'perception' | 'insight',
          cost?: never,
        ) => {
          combat.change(ctx, 'orc', (orc) => ({
            ...orc,
            budget: { ...orc.budget, action: true },
          }));
          const run = await combat.search(ctx, 'orc', {
            skill,
            target: 'mira',
            cost,
          });
          return run.status === 'success' && run.value.difficulty;
        };
        expect(await search('insight')).toBeNull();
        expect(await search('perception')).toBe(18);
        expect(ctx.value.combatants['mira'].effects).toHaveLength(1);
        expect(await search('perception')).toBe(18);
        expect(ctx.value.combatants['mira'].effects).toEqual([]);
        // Not hidden any more.
        expect(await search('perception')).toBeNull();
      },
    );
    expect(combatants['orc'].budget.action).toBe(false);
  });
});

describe('the checks that take an action', () => {
  it('search and study, with the ability given', async () => {
    await play(fight(fighter('mira')), [10, 10], async (combat, ctx) => {
      expect(
        await combat.search(ctx, 'mira', { skill: 'survival' }),
      ).toMatchObject({ value: { skill: 'survival', ability: 'wisdom' } });
      const study = { skill: 'arcana', situation: { difficulty: 12 } } as const;
      expect(codeOf(await combat.study(ctx, 'mira', study))).toBe(
        'combat.spent',
      );
      expect(
        await combat.study(ctx, 'mira', {
          ...study,
          cost: 'bonusAction',
          ability: 'strength',
        }),
      ).toMatchObject({ value: { result: { total: 13, success: true } } });
    });
  });

  it('influence, against the intelligence or 15, better when charmed', async () => {
    const abilities = { ...creature('sage').abilities, intelligence: 18 };
    const sage = addCondition(
      fighter('sage', { creature: creature('sage', { abilities }) }),
      { condition: 'charmed', source: 'mira' },
    );
    await play(
      fight(fighter('mira'), fighter('orc'), sage),
      [10, 10, 11],
      async (combat, ctx) => {
        const skill = 'persuasion';
        expect(
          await combat.influence(ctx, 'mira', { skill, target: 'orc' }),
        ).toMatchObject({ value: { difficulty: 15, advantage: [] } });
        expect(
          await combat.influence(ctx, 'mira', {
            skill,
            target: 'sage',
            cost: 'bonusAction',
            situation: { advantage: ['friendly'] },
          }),
        ).toMatchObject({
          value: { difficulty: 18, advantage: ['friendly', 'target charmed'] },
        });
      },
    );
  });
});

describe('handling objects', () => {
  it('is free once, then takes the action', async () => {
    const state = fight(fighter('mira'), fighter('orc'));
    const { combatants } = await play(state, [], async (combat, ctx) => {
      expect(codeOf(await combat.interact(ctx, 'mira'))).toBe('success');
      expect(await combat.interact(ctx, 'mira')).toMatchObject(
        rejected('combat.spent', { cost: 'interaction' }),
      );
      expect(codeOf(await combat.utilize(ctx, 'mira'))).toBe('success');
      expect(codeOf(await combat.utilize(ctx, 'mira'))).toBe('combat.spent');
      expect(codeOf(await combat.interact(ctx, 'orc'))).toBe(
        'combat.not-its-turn',
      );
    });
    expect(combatants['mira'].budget.action).toBe(false);
  });
});

describe('the Ready action', () => {
  const yes: Decide = () => true as never;
  const trigger = 'the door opens';

  /** The turn of the orc, while mira is ready. */
  async function waiting(response: 'action' | 'move') {
    const state = fight(fighter('mira'), fighter('orc'));
    return turns(state, 1, [], async (combat, ctx) => {
      await combat.move(ctx, 'mira', 20);
      await combat.ready(ctx, 'mira', { trigger, response });
    });
  }

  it('acts later, with the reaction', async () => {
    const state = await waiting('action');
    expect(state.combatants['mira'].effects).toMatchObject([
      {
        id: 'ready',
        until: { id: 'mira', round: 2, phase: 'start' },
        data: { trigger, response: 'action' },
      },
    ]);
    const { combatants } = await play(
      state,
      [2],
      async (combat, ctx) => {
        expect(await combat.trigger(ctx, 'orc')).toBe(false);
        expect(await combat.trigger(ctx, 'mira')).toBe(true);
        const free = { ...swing, cost: null };
        expect(codeOf(await combat.attack(ctx, free))).toBe('success');
        expect(await combat.trigger(ctx, 'mira')).toBe(false);
        expect(codeOf(await combat.move(ctx, 'mira', 5))).toBe(
          'combat.not-its-turn',
        );
      },
      yes,
    );
    expect(combatants['mira'].budget.reaction).toBe(false);
    expect(combatants['mira'].effects).toEqual([]);
  });

  it('may ignore the trigger, and wait for the next one', async () => {
    const { combatants } = await play(
      await waiting('action'),
      [],
      async (combat, ctx) => {
        expect(await combat.trigger(ctx, 'mira')).toBe(false);
      },
    );
    expect(combatants['mira'].effects).toHaveLength(1);
    expect(combatants['mira'].budget.reaction).toBe(true);
  });

  it('moves up to its speed in the turn of another', async () => {
    await play(
      await waiting('move'),
      [],
      async (combat, ctx) => {
        await combat.trigger(ctx, 'mira');
        expect(codeOf(await combat.move(ctx, 'mira', 25))).toBe('success');
        expect(await combat.move(ctx, 'mira', 10)).toMatchObject(
          rejected('combat.no-movement', { needed: 10, left: 5 }),
        );
      },
      yes,
    );
  });

  it('adds its speed to a move in its own turn', async () => {
    const { combatants } = await play(
      fight(fighter('mira')),
      [],
      async (combat, ctx) => {
        await combat.move(ctx, 'mira', 20);
        await combat.ready(ctx, 'mira', { trigger, response: 'move' });
        await combat.trigger(ctx, 'mira');
      },
      yes,
    );
    expect(movementLeft(combatants['mira'])).toBe(40);
  });
});
