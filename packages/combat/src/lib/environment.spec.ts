import type { Creature, Senses, Size } from '@fdw-dnd5/character';
import { hasCondition, type Decide } from '@fdw-dnd5/effects';
import { createGear, type Weapon } from '@fdw-dnd5/equipment';
import {
  Pipeline,
  defineOrders,
  replay,
  type IMiddlewareContext,
} from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';
import { createCursor } from '@fdw-tgk/turn';
import {
  Combat,
  addCondition,
  afterFight,
  applyEffect,
  attackTest,
  canSee,
  controllerOf,
  coverBonus,
  createCombatant,
  currentSpeed,
  exhaust,
  movementLeft,
  revive,
  ridersOf,
  staysAloft,
  takeDamage,
  type AttackRequest,
  type CombatRefusal,
  type CombatState,
  type Combatant,
  type CombatantInput,
} from '../index.js';

/** The creatures and what surrounds them: sizes, senses, water, mounts… */

type Context = IMiddlewareContext<CombatState, CombatRefusal>;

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
const gear = createGear({
  weapons: [
    weapon('sword'),
    weapon('spear', { damageType: 'piercing', properties: ['thrown'], range }),
    weapon('dart', { ranged: true, properties: ['thrown'], range }),
    weapon('lance', { properties: ['two-handed', 'mounted'] }),
    weapon('hammer', { mastery: 'push' }),
    weapon('maul', { mastery: 'topple' }),
  ],
  training: {
    armor: ['shield'],
    weapons: ['martial'],
    masteries: ['hammer', 'maul'],
  },
});

type Input = Partial<CombatantInput> & { size?: Size; senses?: Senses };

const fighter = (
  id: string,
  { size, senses, ...input }: Input = {},
): Combatant =>
  createCombatant({
    creature: creature(id, {
      ...(size && { size }),
      ...(senses && { senses }),
    }),
    gear,
    hitPoints: 30,
    wielded: ['sword'],
    ...input,
  });
const horse = (input: Input = {}) =>
  fighter('horse', { size: 'large', speed: 60, wielded: [], ...input });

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

/** The refusal of an action, or `null`. */
async function reason(
  run: Promise<
    { status: 'success' } | { status: 'failure'; reason: CombatRefusal }
  >,
) {
  const result = await run;
  return result.status === 'failure' ? result.reason : null;
}
const code = async (run: Parameters<typeof reason>[0]) =>
  (await reason(run))?.code;

const names = ({ events }: CombatState) => events.map(({ name }) => name);
const ids = ({ turn }: CombatState) => turn.order.map(({ id }) => id);

const swing: AttackRequest = {
  attacker: 'mira',
  target: 'orc',
  weapon: 'sword',
  distance: 5,
};

describe('what slows a creature down', () => {
  const plate = {
    id: 'plate-armor',
    category: 'heavy',
    base: 18,
    strength: 17,
  } as const;
  const wearing = (strength: number, more: Partial<CombatantInput> = {}) =>
    createCombatant({
      creature: creature('mira'),
      gear: createGear({ armor: { ...plate, strength } }),
      hitPoints: 10,
      ...more,
    });

  it('an armor that asks for more strength takes 10 feet', () => {
    expect(currentSpeed(wearing(16))).toBe(30);
    expect(currentSpeed(wearing(17))).toBe(20);
    expect(currentSpeed(wearing(17, { speeds: { climb: 20 } }), 'climb')).toBe(
      10,
    );
    expect(currentSpeed(wearing(17, { speed: 5 }))).toBe(0);
  });

  it('an overload leaves 5 feet at most', () => {
    const slow = wearing(17, { overloaded: true });
    expect(currentSpeed(slow)).toBe(5);
    expect(movementLeft(slow)).toBe(5);
    expect(currentSpeed({ ...slow, exhaustion: 4 })).toBe(0);
  });
});

describe('the special speeds', () => {
  const eagle = () => fighter('mira', { speed: 10, speeds: { fly: 60 } });

  it('change by the same amounts as the speed', () => {
    const slowed = applyEffect(exhaust(eagle()), {
      id: 'slow',
      modifiers: { speed: -10 },
    });
    expect(currentSpeed(slowed)).toBe(0);
    expect(currentSpeed(slowed, 'fly')).toBe(45);
    // No speed at all: nothing to raise.
    const hasted = applyEffect(eagle(), {
      id: 'haste',
      modifiers: { speed: 10 },
    });
    expect(currentSpeed(hasted, 'swim')).toBe(0);
    const held = addCondition(eagle(), { condition: 'grappled' });
    expect(currentSpeed(held, 'fly')).toBe(0);
  });

  it('share what is used of the movement', async () => {
    const after = await play(fight(eagle()), [], async (combat, ctx) => {
      await combat.move(ctx, 'mira', 50, { movement: 'fly' });
      expect(movementLeft(ctx.value.combatants['mira'], 'fly')).toBe(10);
      expect(await reason(combat.move(ctx, 'mira', 5))).toEqual({
        code: 'combat.no-movement',
        detail: { needed: 5, left: 0 },
      });
    });
    expect(after.combatants['mira'].budget.moved).toBe(50);
  });

  it('save the extra cost of climbing and swimming', async () => {
    const mira = fighter('mira', { speeds: { climb: 20 } });
    const after = await play(fight(mira), [], async (combat, ctx) => {
      await combat.move(ctx, 'mira', 5, { movement: 'climb' });
      await combat.move(ctx, 'mira', 5, { movement: 'swim' });
      // In a difficult terrain, three feet for one.
      await combat.move(ctx, 'mira', 5, { movement: 'swim', difficult: true });
    });
    expect(after.combatants['mira'].budget.moved).toBe(5 + 10 + 15);
  });

  it('are needed to fly and burrow, and not to be prone', async () => {
    await play(fight(eagle()), [], async (combat, ctx) => {
      expect(
        await reason(combat.move(ctx, 'mira', 5, { movement: 'burrow' })),
      ).toEqual({ code: 'combat.no-speed', detail: { movement: 'burrow' } });
      await combat.knockProne(ctx, 'mira');
      expect(await code(combat.move(ctx, 'mira', 5, { movement: 'fly' }))).toBe(
        'combat.prone',
      );
    });
  });

  it('are checked', () => {
    expect(() => fighter('mira', { speeds: { swim: -5 } })).toThrow(
      'swim speed of "mira"',
    );
    expect(
      fighter('mira', { speeds: { fly: 30, hover: true } }).speeds,
    ).toEqual({ fly: 30, hover: true });
  });

  it('keep a creature in the air, unless something stops it', () => {
    const prone = addCondition(eagle(), { condition: 'prone' });
    const stunned = addCondition(eagle(), { condition: 'stunned' });
    const held = addCondition(eagle(), { condition: 'restrained' });
    expect(staysAloft(eagle())).toBe(true);
    expect([prone, stunned, held].map(staysAloft)).toEqual([
      false,
      false,
      false,
    ]);
    const ghost = { ...stunned, speeds: { fly: 40, hover: true } };
    expect(staysAloft(ghost)).toBe(true);
    expect(staysAloft({ ...ghost, dead: true })).toBe(false);
  });
});

describe('a jump', () => {
  it('goes twice as far after a run-up', async () => {
    const after = await play(
      fight(fighter('mira')),
      [],
      async (combat, ctx) => {
        const long = { kind: 'long', feet: 12, running: true } as const;
        const refusal = {
          code: 'combat.too-far',
          detail: { feet: 12, max: 8 },
        };
        // It has not moved yet.
        expect(await reason(combat.jump(ctx, 'mira', long))).toEqual(refusal);
        await combat.move(ctx, 'mira', 10);
        expect(
          await reason(combat.jump(ctx, 'mira', { ...long, running: false })),
        ).toEqual(refusal);
        expect(await reason(combat.jump(ctx, 'mira', long))).toBeNull();
        expect(
          await code(combat.jump(ctx, 'mira', { kind: 'high', feet: 4 })),
        ).toBe('combat.too-far');
        await combat.jump(ctx, 'mira', { kind: 'high', feet: 3 });
      },
    );
    expect(after.combatants['mira'].budget.moved).toBe(10 + 12 + 3);
  });

  it('asks for a check to land in a difficult terrain', async () => {
    const jump = { kind: 'long', feet: 5, difficult: true } as const;
    const after = await play(
      fight(fighter('mira')),
      [10, 9],
      async (combat, ctx) => {
        const landed = await combat.jump(ctx, 'mira', jump);
        expect(landed).toMatchObject({ value: { skill: 'acrobatics' } });
        expect(hasCondition(ctx.value.combatants['mira'], 'prone')).toBe(false);
        await combat.jump(ctx, 'mira', jump);
        expect(await code(combat.jump(ctx, 'mira', jump))).toBe('combat.prone');
      },
    );
    expect(hasCondition(after.combatants['mira'], 'prone')).toBe(true);
  });
});

describe('a fall', () => {
  const hitPoints = (state: CombatState) =>
    state.combatants['mira'].hitPoints.current;

  it('hurts for 1d6 every 10 feet, and leaves prone', async () => {
    const after = await play(
      fight(fighter('mira')),
      [3, 4],
      async (combat, ctx) => {
        await combat.fall(ctx, 'mira', 29);
      },
    );
    expect(hitPoints(after)).toBe(23);
    expect(hasCondition(after.combatants['mira'], 'prone')).toBe(true);
  });

  it('is of 20d6 at most', async () => {
    const mira = fighter('mira', { hitPoints: 100 });
    const dice = Array.from({ length: 20 }, () => 1);
    const after = await play(fight(mira), dice, async (combat, ctx) => {
      await combat.fall(ctx, 'mira', 900);
    });
    expect(hitPoints(after)).toBe(80);
  });

  it('is nothing from too low, for the dead, or without damage', async () => {
    const mira = fighter('mira', {
      defenses: { immunities: ['bludgeoning'] },
    });
    const orc = { ...fighter('orc'), dead: true };
    const after = await play(fight(mira, orc), [6], async (combat, ctx) => {
      expect(await combat.fall(ctx, 'mira', 9)).toMatchObject({ value: null });
      expect(await combat.fall(ctx, 'orc', 50)).toMatchObject({ value: null });
      await combat.fall(ctx, 'mira', 10);
    });
    expect(hasCondition(after.combatants['mira'], 'prone')).toBe(false);
  });

  it('is halved by a dive into water, with the reaction', async () => {
    const yes: Decide = () => true as never;
    const dive = (rolls: number[], decide?: Decide) =>
      play(
        fight(fighter('mira')),
        rolls,
        async (combat, ctx) => {
          await combat.fall(ctx, 'mira', 20, { liquid: true });
        },
        decide,
      );
    // Athletics, with the strength.
    const success = await dive([12, 5, 5], yes);
    expect(hitPoints(success)).toBe(25);
    expect(success.combatants['mira'].budget.reaction).toBe(false);
    expect(hitPoints(await dive([11, 5, 5], yes))).toBe(20);
    expect(hitPoints(await dive([5, 5]))).toBe(20);
  });
});

describe('the size', () => {
  it('limits a grapple and a shove to one more', async () => {
    const state = fight(
      fighter('mira', { wielded: [], attacksPerAction: 3 }),
      fighter('ogre', { size: 'large' }),
      fighter('giant', { size: 'huge' }),
    );
    await play(state, [1], async (combat, ctx) => {
      const at = (target: string) => ({
        attacker: 'mira',
        target,
        distance: 5,
      });
      expect(await reason(combat.grapple(ctx, at('giant')))).toEqual({
        code: 'combat.too-large',
        detail: { id: 'giant' },
      });
      expect(
        await code(combat.shove(ctx, { ...at('giant'), effect: 'push' })),
      ).toBe('combat.too-large');
      expect(await code(combat.grapple(ctx, at('ogre')))).toBeUndefined();
    });
  });

  it('makes a tiny or much smaller creature free to drag', async () => {
    const moved = async (mira: Size, orc: Size) => {
      const held = addCondition(fighter('orc', { size: orc }), {
        condition: 'grappled',
        source: 'mira',
      });
      const state = fight(fighter('mira', { size: mira }), held);
      const after = await play(state, [], async (combat, ctx) => {
        await combat.move(ctx, 'mira', 10, { dragging: 'orc' });
      });
      return after.combatants['mira'].budget.moved;
    };
    expect(await moved('medium', 'small')).toBe(20);
    expect(await moved('large', 'small')).toBe(10);
    expect(await moved('tiny', 'tiny')).toBe(10);
  });

  it('stops the Push mastery above large', async () => {
    const pushed = async (size: Size) => {
      const mira = fighter('mira', { wielded: ['hammer'] });
      const state = fight(mira, fighter('orc', { size }));
      const after = await play(state, [15, 1], async (combat, ctx) => {
        await combat.attack(ctx, { ...swing, weapon: 'hammer' });
      });
      return names(after).includes('combat.pushed');
    };
    expect(await pushed('large')).toBe(true);
    expect(await pushed('huge')).toBe(false);
  });
});

describe('the senses', () => {
  const blind = { condition: 'blinded' } as const;
  const unseen = { condition: 'invisible' } as const;
  /** Who gives advantage and disadvantage to a swing, once it is rolled. */
  const modes = async (mira: Combatant, orc: Combatant, distance = 5) => {
    let test;
    await play(fight(mira, orc), [1, 1, 1, 1], async (combat, ctx) => {
      const run = await combat.test(
        ctx,
        attackTest(mira, orc, gear.weapons[distance > 5 ? 2 : 0], { distance }),
      );
      if (run.status === 'success') test = run.value;
    });
    return test;
  };

  it('see the invisible within their range', async () => {
    const orc = addCondition(fighter('orc'), unseen);
    for (const sense of ['blindsight', 'truesight'] as const) {
      const mira = fighter('mira', { senses: { [sense]: 10 } });
      expect(await modes(mira, orc)).toMatchObject({ disadvantage: [] });
      expect(await modes(mira, orc, 15)).toMatchObject({
        disadvantage: ['target invisible'],
      });
      // And the other way around.
      expect(await modes(orc, mira)).toMatchObject({ advantage: [] });
    }
    // Neither of these is sight.
    const mira = fighter('mira', {
      senses: { tremorsense: 60, darkvision: 60 },
    });
    expect(await modes(orc, mira)).toMatchObject({ advantage: ['invisible'] });
  });

  it('do without the eyes, for blindsight alone', async () => {
    const orc = fighter('orc');
    const bat = addCondition(
      fighter('mira', { senses: { blindsight: 30 } }),
      blind,
    );
    expect(await modes(bat, orc)).toMatchObject({ disadvantage: [] });
    expect(await modes(orc, bat)).toMatchObject({ advantage: [] });
    const seer = addCondition(
      fighter('mira', { senses: { truesight: 30 } }),
      blind,
    );
    expect(await modes(seer, orc)).toMatchObject({ disadvantage: ['blinded'] });
    expect(await modes(orc, seer)).toMatchObject({
      advantage: ['target blinded'],
    });
  });

  it('tell whether an enemy is in the way of a shot', () => {
    const orc = fighter('orc');
    const dart = gear.weapons[2];
    const shot = (mira: Combatant) =>
      attackTest(mira, orc, dart, { distance: 5 }).disadvantage;
    expect(shot(fighter('mira'))).toEqual(['enemy too close']);
    // It cannot see who shoots.
    expect(shot(addCondition(fighter('mira'), unseen))).toEqual([]);
  });

  it('allow an opportunity attack on the invisible', async () => {
    const mover = addCondition(fighter('orc'), unseen);
    const strike = async (senses: Senses) => {
      let made = 0;
      await play(
        fight(mover, fighter('mira', { senses })),
        [1],
        async (combat, ctx) => {
          made = (await combat.leaveReach(ctx, 'orc', [{ attacker: 'mira' }]))
            .length;
        },
        () => true as never,
      );
      return made;
    };
    expect(await strike({ blindsight: 10 })).toBe(1);
    expect(await strike({})).toBe(0);
  });

  it('are nothing by default', () => {
    const seer = { effects: [], senses: {} };
    expect(canSee(seer, seer, 500)).toBe(true);
  });
});

describe('a cover', () => {
  it('adds to the armor class, or to what replaces it', () => {
    const [mira, orc] = [fighter('mira'), fighter('orc')];
    const difficulty = (more: Partial<AttackRequest>) =>
      attackTest(mira, orc, gear.weapons[0], { distance: 5, ...more })
        .difficulty;
    expect(difficulty({ cover: 'half' })).toBe(12);
    expect(difficulty({ cover: 'three-quarters' })).toBe(15);
    expect(difficulty({ cover: 'half', situation: { difficulty: 18 } })).toBe(
      20,
    );
    expect(coverBonus('half')).toEqual({ label: 'half cover', value: 2 });
  });

  it('protects from everything when total', async () => {
    const state = fight(fighter('orc'), fighter('mira'));
    await play(
      state,
      [],
      async (combat, ctx) => {
        expect(
          await reason(
            combat.attack(ctx, { ...swing, cost: null, cover: 'total' }),
          ),
        ).toEqual({ code: 'combat.covered', detail: { target: 'orc' } });
        // Not even offered.
        const threat = { attacker: 'mira', cover: 'total' } as const;
        expect(await combat.leaveReach(ctx, 'orc', [threat])).toEqual([]);
      },
      () => true as never,
    );
  });
});

describe('underwater', () => {
  const under = { underwater: true };
  const test = (mira: Input, id: string, distance = 5, orc: Input = {}) => {
    const used = gear.weapons.find((other) => other.id === id);
    return attackTest(
      fighter('mira', mira),
      fighter('orc', orc),
      used ?? weapon(id, { category: 'unarmed' }),
      { distance },
    );
  };

  it('slows down a blow that does not pierce, unless one swims', () => {
    expect(test(under, 'sword').disadvantage).toEqual(['underwater']);
    expect(test(under, 'spear').disadvantage).toEqual([]);
    expect(test(under, 'unarmed-strike').disadvantage).toEqual([]);
    expect(
      test({ ...under, speeds: { swim: 30 } }, 'sword').disadvantage,
    ).toEqual([]);
    // From the bank.
    expect(test({}, 'sword', 5, under).disadvantage).toEqual([]);
  });

  it('stops a shot beyond its normal range, on either side', async () => {
    expect(test(under, 'dart', 20).disadvantage).toEqual(['underwater']);
    expect(test({}, 'spear', 20, under).disadvantage).toEqual(['underwater']);
    expect(test({}, 'dart', 25, under).automatic).toBe('failure');
    expect(test({}, 'dart', 25).automatic).toBeNull();
    const state = fight(
      fighter('mira', { wielded: ['dart'] }),
      fighter('orc', under),
    );
    const after = await play(state, [], async (combat, ctx) => {
      const run = await combat.attack(ctx, {
        ...swing,
        weapon: 'dart',
        distance: 25,
      });
      expect(run).toMatchObject({
        value: { test: { rolls: [], result: { success: false } } },
      });
    });
    // A dart leaves the hand, as anything thrown.
    expect(after.combatants['mira'].wielded).toEqual([]);
  });

  it('halves fire, once', async () => {
    const orc = fighter('orc', {
      ...under,
      defenses: { resistances: ['fire'] },
    });
    const state = fight(fighter('mira', under), orc);
    const after = await play(state, [8, 8], async (combat, ctx) => {
      for (const target of ['mira', 'orc']) {
        await combat.damage(ctx, {
          target,
          parts: [{ dice: '1d8', type: 'fire' }],
        });
      }
    });
    expect(after.combatants['mira'].hitPoints.current).toBe(26);
    expect(after.combatants['orc'].hitPoints.current).toBe(26);
  });
});

describe('a mount', () => {
  const party = (rider: Input = {}, steed: Input = {}) =>
    fight(fighter('mira', rider), fighter('orc'), horse(steed));
  const mounted = (rider: Input = {}, steed: Input = {}) =>
    party({ riding: { mount: 'horse', controlled: true }, ...rider }, steed);

  it('takes the initiative of its rider, and acts at once', async () => {
    const state = party();
    state.combatants['horse'].budget = {
      ...state.combatants['horse'].budget,
      action: false,
      reaction: false,
      moved: 60,
    };
    const after = await play(state, [], async (combat, ctx) => {
      expect(await reason(combat.mount(ctx, 'mira', 'horse'))).toBeNull();
      expect(await code(combat.move(ctx, 'mira', 5))).toBe('combat.mounted');
      expect(await reason(combat.dash(ctx, 'horse'))).toBeNull();
      expect(await reason(combat.move(ctx, 'horse', 120))).toBeNull();
    });
    const { mira, horse: steed } = after.combatants;
    expect(mira.riding).toEqual({ mount: 'horse', controlled: true });
    expect(mira.budget.moved).toBe(15);
    expect(steed.budget.reaction).toBe(false);
    expect(ids(after)).toEqual(['horse', 'mira', 'orc']);
    expect(after.turn.order[0].initiative).toBe(20);
    expect(controllerOf(after, 'horse')).toBe('mira');
    expect(ridersOf(after, 'horse')).toEqual(['mira']);
  });

  it('only dashes, disengages and dodges when controlled', async () => {
    await play(mounted(), [], async (combat, ctx) => {
      expect(
        await reason(combat.attack(ctx, { ...swing, attacker: 'horse' })),
      ).toMatchObject({ code: 'combat.not-wielded' });
      const kick = { ...swing, attacker: 'horse', weapon: 'unarmed-strike' };
      expect(await reason(combat.attack(ctx, kick))).toEqual({
        code: 'combat.controlled',
        detail: { by: 'mira' },
      });
      expect(await code(combat.dodge(ctx, 'horse'))).toBeUndefined();
      expect(
        await code(combat.disengage(ctx, 'horse', 'bonusAction')),
      ).toBeUndefined();
      expect(ctx.value.combatants['horse'].dodging).toBe(true);
    });
  });

  it('does nothing on its own place in the turns', async () => {
    const combat = new Combat(loadedRoller([15, 5]));
    const seen: unknown[] = [];
    combat.turn.actions.use({
      source: 'game',
      order: step,
      middleware: async (ctx) => {
        const { current } = ctx.value.turn;
        seen.push([current, await code(combat.dodge(ctx, 'horse'))]);
        await ctx.next();
      },
    });
    // The rider is slower: the horse comes down to its place.
    const { state } = await combat.begin([
      horse(),
      fighter('mira', { riding: { mount: 'horse', controlled: true } }),
    ]);
    expect(state.turn).toMatchObject({
      current: 'horse',
      order: [
        { id: 'horse', initiative: 5 },
        { id: 'mira', initiative: 5 },
      ],
    });
    let next = state;
    for (let turn = 0; turn < 3; turn += 1) {
      const result = await combat.turn.run(next);
      if (result.status === 'failure') throw new Error(result.reason.code);
      next = { ...result.value, events: [] };
      // It dodges until its next turn, through those of the others.
      expect(next.combatants['horse'].dodging).toBe(turn === 1);
    }
    expect(seen).toEqual([
      ['horse', 'combat.not-its-turn'],
      ['mira', undefined],
      ['horse', 'combat.not-its-turn'],
    ]);
    expect(afterFight(next)[1].riding).not.toBeNull();
  });

  it('keeps its turns and its actions when independent', async () => {
    const after = await play(party(), [], async (combat, ctx) => {
      await combat.mount(ctx, 'mira', 'horse', { controlled: false });
      expect(await code(combat.dash(ctx, 'horse'))).toBe('combat.not-its-turn');
    });
    expect(ids(after)).toEqual(['mira', 'orc', 'horse']);
    expect(controllerOf(after, 'horse')).toBeNull();

    const combat = new Combat(loadedRoller([15, 5]));
    const riding = { mount: 'horse', controlled: false };
    const { state } = await combat.begin([
      horse(),
      fighter('mira', { riding }),
    ]);
    expect(state.turn.order[0].initiative).toBe(15);
    await expect(
      new Combat(loadedRoller([10])).begin([fighter('mira', { riding })]),
    ).rejects.toThrow('"horse" is not in the fight');
  });

  it.each<[string, CombatState]>([
    ['is not larger', party({ size: 'large' })],
    ['is dead', fight(fighter('mira'), { ...horse(), dead: true })],
    [
      'is unconscious',
      fight(
        fighter('mira'),
        addCondition(horse(), { condition: 'unconscious' }),
      ),
    ],
    ['rides', party({}, { riding: { mount: 'orc', controlled: false } })],
    [
      'has a rider who directs it',
      fight(
        fighter('mira'),
        fighter('orc', { riding: { mount: 'horse', controlled: true } }),
        horse(),
      ),
    ],
    [
      'would carry a mount',
      fight(
        fighter('mira'),
        fighter('pip', {
          size: 'small',
          riding: { mount: 'mira', controlled: false },
        }),
        horse(),
      ),
    ],
  ])('is refused when it %s', async (_, state) => {
    await play(state, [], async (combat, ctx) => {
      expect(await reason(combat.mount(ctx, 'mira', 'horse'))).toEqual({
        code: 'combat.no-mount',
        detail: { id: 'horse' },
      });
    });
  });

  it('takes movement, on its own turn, to get on and off', async () => {
    await play(party(), [], async (combat, ctx) => {
      expect(await code(combat.mount(ctx, 'orc', 'horse'))).toBe(
        'combat.not-its-turn',
      );
      expect(await code(combat.dismount(ctx, 'mira'))).toBe(
        'combat.not-mounted',
      );
      expect(await code(combat.unseat(ctx, 'mira'))).toBe('combat.not-mounted');
      await combat.mount(ctx, 'mira', 'horse');
      expect(await code(combat.mount(ctx, 'mira', 'horse'))).toBe(
        'combat.mounted',
      );
      expect(await code(combat.dismount(ctx, 'mira'))).toBeUndefined();
      expect(ctx.value.combatants['mira'].riding).toBeNull();
      expect(await code(combat.mount(ctx, 'mira', 'horse'))).toBe(
        'combat.no-movement',
      );
    });
    await play(party({ speed: 0 }), [], async (combat, ctx) => {
      expect(await code(combat.mount(ctx, 'mira', 'horse'))).toBe(
        'combat.no-movement',
      );
    });
  });

  it('frees a hand for a lance and a shield', async () => {
    const lance = (input: Input) => {
      const shield = { id: 'shield', bonus: 2 };
      const state = mounted({
        gear: createGear({ ...gear, shield }),
        wielded: ['lance'],
        ...input,
      });
      return play(state, [1], async (combat, ctx) => {
        const run = combat.attack(ctx, { ...swing, weapon: 'lance' });
        expect(await code(run)).toBe(
          input.riding === null ? 'combat.no-free-hand' : undefined,
        );
      });
    };
    await lance({});
    await lance({ riding: null });
  });

  it('shakes its rider when it is pushed or falls', async () => {
    const after = await play(
      mounted({ attacksPerAction: 2 }),
      [10, 9],
      async (combat, ctx) => {
        await combat.push(ctx, 'horse', 'orc', 10);
        expect(ctx.value.combatants['mira'].riding).not.toBeNull();
        await combat.knockProne(ctx, 'horse');
        // Already prone: nothing more to shake.
        await combat.knockProne(ctx, 'horse');
      },
    );
    const { mira } = after.combatants;
    expect(mira.riding).toBeNull();
    expect(hasCondition(mira, 'prone')).toBe(true);
    expect(after.events).toEqual([
      { name: 'combat.pushed', data: { id: 'horse', by: 'orc', feet: 10 } },
      { name: 'combat.unseated', data: { id: 'mira', mount: 'horse' } },
    ]);
  });

  it('loses a rider who is pushed, or knocked prone', async () => {
    const pushed = await play(mounted(), [], async (combat, ctx) => {
      await combat.push(ctx, 'mira', 'orc', 5);
    });
    expect(names(pushed)).toEqual(['combat.pushed', 'combat.unseated']);
    expect(hasCondition(pushed.combatants['mira'], 'prone')).toBe(false);

    const orc = fighter('orc', { wielded: ['maul'] });
    const rider = fighter('mira', {
      riding: { mount: 'horse', controlled: true },
    });
    // The attack, its damage, the save of the mastery, then to stay on.
    const toppled = await play(
      fight(orc, rider, horse()),
      [15, 1, 2, 15],
      async (combat, ctx) => {
        await combat.attack(ctx, {
          ...swing,
          attacker: 'orc',
          target: 'mira',
          weapon: 'maul',
        });
      },
    );
    expect(toppled.combatants['mira'].riding).not.toBeNull();
    expect(hasCondition(toppled.combatants['mira'], 'prone')).toBe(true);
  });

  it('is left at once when either of the two collapses', async () => {
    for (const id of ['mira', 'horse']) {
      const after = await play(mounted(), [], async (combat, ctx) => {
        combat.change(ctx, id, (value) => takeDamage(value, 30));
      });
      expect(after.combatants['mira'].riding).toBeNull();
      expect(names(after)).toEqual(['combat.died', 'combat.unseated']);
    }
  });

  it('does not shake a creature immune to being prone', async () => {
    const steed = { defenses: { conditions: ['prone' as const] } };
    await play(mounted({}, steed), [], async (combat, ctx) => {
      await combat.knockProne(ctx, 'horse');
      expect(ctx.value.combatants['mira'].riding).not.toBeNull();
    });
  });
});

describe('back from the dead', () => {
  it('gives the turns back, at the same place', async () => {
    const orc = fighter('orc');
    const state = fight(fighter('mira'), orc, fighter('elf'));
    const after = await play(state, [], async (combat, ctx) => {
      combat.change(ctx, 'orc', (value) => takeDamage(value, 30));
      expect(ctx.value.turn.order[1].left).toBe(true);
      await combat.knockProne(ctx, 'orc'); // no effect on the dead
      combat.change(ctx, 'orc', (value) => revive(value));
    });
    expect(after.combatants['orc']).toEqual({
      ...orc,
      hitPoints: { current: 1, max: 30, temporary: 0 },
    });
    expect(after.turn).toEqual(state.turn);
    expect(names(after)).toEqual(['combat.died', 'combat.revived']);
  });

  it('wakes up, forgets the death saves and a level of exhaustion', () => {
    const mira = fighter('mira', { deathSaves: true });
    const downed = takeDamage(mira, 30);
    const dead = takeDamage(downed, 40);
    expect(dead.dead).toBe(true);
    const back = revive(dead, 5);
    expect(back).toMatchObject({
      dead: false,
      hitPoints: { current: 5 },
      deathSaves: { successes: 0, failures: 0, stable: false },
    });
    expect(hasCondition(back, 'unconscious')).toBe(false);
    expect(hasCondition(back, 'prone')).toBe(true);
    expect(revive(exhaust(mira, 6)).exhaustion).toBe(5);
  });

  it('changes nothing for the living, and gives hit points', () => {
    const mira = fighter('mira');
    expect(revive(mira)).toBe(mira);
    expect(() => revive({ ...mira, dead: true }, 0)).toThrow('hit points');
  });
});
