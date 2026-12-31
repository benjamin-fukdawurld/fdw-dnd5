import {
  abilityCheck,
  savingThrow,
  type Creature,
  type Situation,
} from '@fdw-dnd5/character';
import { d20Order, d20Pipeline } from '@fdw-dnd5/core';
import { conditionsOf, type Condition } from '@fdw-dnd5/effects';
import { createGear, type Weapon } from '@fdw-dnd5/equipment';
import {
  Pipeline,
  before,
  defineOrders,
  replay,
  type IMiddlewareContext,
} from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';
import { createCursor } from '@fdw-tgk/turn';
import {
  Combat,
  addCondition,
  attackOrder,
  attackTest,
  combatTest,
  conditionsEffect,
  createCombatant,
  createDamage,
  damageOrder,
  exhaust,
  grantTemporary,
  healingOrder,
  initiativeTest,
  resolveDamage,
  takeDamage,
  type AttackRequest,
  type CombatRefusal,
  type CombatState,
  type CombatTest,
  type Combatant,
  type CombatantInput,
  type DamageRequest,
} from '../index.js';

type Context = IMiddlewareContext<CombatState, CombatRefusal>;

const creature = (id: string, dexterity = 10): Creature => ({
  id,
  abilities: {
    strength: 16,
    dexterity,
    constitution: 10,
    intelligence: 10,
    wisdom: 10,
    charisma: 10,
  },
  proficiencyBonus: 2,
  saves: [],
  skills: {},
});

const melee = (id: string, more: Partial<Weapon> = {}): Weapon => ({
  id,
  category: 'martial',
  ranged: false,
  damage: '1d8',
  damageType: 'slashing',
  properties: [],
  ...more,
});
const weapons = [
  melee('longsword', { versatile: '1d10' }),
  melee('greatsword', { damage: '2d6', properties: ['two-handed'] }),
  melee('glaive', { properties: ['reach', 'two-handed'] }),
  melee('bite', { properties: ['natural'] }),
  melee('handaxe', {
    properties: ['thrown', 'light'],
    range: { normal: 20, long: 60 },
  }),
  melee('bow', {
    ranged: true,
    properties: ['ammunition', 'two-handed'],
    range: { normal: 80, long: 320 },
  }),
  melee('broken-bow', { ranged: true }),
];
const gear = createGear({
  weapons,
  training: { armor: ['shield'], weapons: ['martial'] },
});
const shielded = createGear({ ...gear, shield: { id: 'shield', bonus: 2 } });

const fighter = (id: string, input: Partial<CombatantInput> = {}): Combatant =>
  createCombatant({
    creature: creature(id),
    gear,
    hitPoints: 20,
    wielded: ['longsword'],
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

/** Runs `fn` on a state, outside of the turns. */
async function play(state: CombatState, fn: (ctx: Context) => Promise<void>) {
  const pipeline = new Pipeline<CombatState, CombatRefusal>();
  pipeline.use({ source: 'test', order: step, middleware: fn });
  const result = await pipeline.run(state);
  if (result.status === 'failure') throw new Error(result.reason.code);
  expect(replay(state, result.journal)).toEqual(result.value);
  expect(Object.values(result.value.pending)).toEqual(Array(7).fill(null));
  return result.value;
}

const swing: AttackRequest = {
  attacker: 'mira',
  target: 'orc',
  weapon: 'longsword',
  distance: 5,
};

/** One attack of mira on the orc: how it ends, and the state after it. */
async function attack(
  rolls: number[],
  request: Partial<AttackRequest> = {},
  {
    mira = fighter('mira'),
    orc = fighter('orc'),
    combat = new Combat(loadedRoller(rolls)),
  }: { mira?: Combatant; orc?: Combatant; combat?: Combat } = {},
) {
  let result!: Awaited<ReturnType<Combat['attack']>>;
  const initial = fight(mira, orc);
  const state = await play(initial, async (ctx) => {
    result = await combat.attack(ctx, { ...swing, ...request });
  });
  return {
    initial,
    state,
    mira: state.combatants['mira'],
    orc: state.combatants['orc'],
    attack: result.status === 'success' ? result.value : null,
    refused: result.status === 'failure' ? result.reason : null,
  };
}

describe('an attack', () => {
  it('hits, and takes the hit points', async () => {
    const { orc, mira, attack: made, state } = await attack([5, 6]);
    expect(made?.test?.result).toMatchObject({ total: 10, success: true });
    expect(made?.damage?.result?.total).toBe(9);
    expect(orc.hitPoints.current).toBe(11);
    expect(mira.budget.action).toBe(false);
    expect(state.events).toEqual([
      { name: 'combat.damaged', data: { id: 'orc', amount: 9 } },
    ]);
  });

  it('misses, but costs the action', async () => {
    const { orc, mira, attack: made } = await attack([4]);
    expect(made?.damage).toBeNull();
    expect(orc.hitPoints.current).toBe(20);
    expect(mira.budget.action).toBe(false);
  });

  it('doubles the dice of a critical hit, not the bonuses', async () => {
    const { attack: made } = await attack([20, 6, 7]);
    expect(made?.damage).toMatchObject({
      critical: true,
      result: { total: 16 },
    });
  });

  it('takes the difficulty of the situation for a cover', async () => {
    const { attack: made } = await attack([5], {
      situation: { difficulty: 12 },
    });
    expect(made?.test?.result?.success).toBe(false);
  });

  it('uses the ability given, for the damage too', async () => {
    const { attack: made } = await attack([15, 6], { ability: 'charisma' });
    expect(made?.test?.result?.total).toBe(17);
    expect(made?.damage?.result?.total).toBe(6);
  });

  it('kills, and takes the dead out of the turns', async () => {
    const orc = fighter('orc', { hitPoints: 5 });
    const { state } = await attack([15, 6], {}, { orc });
    expect(state.combatants['orc'].dead).toBe(true);
    expect(state.turn.order[1]).toMatchObject({ id: 'orc', left: true });
    expect(state.events.map(({ name }) => name)).toEqual([
      'combat.damaged',
      'combat.died',
    ]);
  });

  it('knocks out who makes death saves', async () => {
    const orc = fighter('orc', { hitPoints: 5, deathSaves: true });
    const { state } = await attack([15, 6], {}, { orc });
    expect(state.turn.order[1].left).toBe(false);
    expect(state.events[1]).toEqual({
      name: 'combat.downed',
      data: { id: 'orc' },
    });
  });

  it('says who or what is unknown', async () => {
    await expect(attack([], { target: 'elf' })).rejects.toThrow();
    await expect(attack([], { attacker: 'toString' })).rejects.toThrow();
    await expect(attack([], { weapon: 'spoon' })).rejects.toThrow();
    await expect(attack([], { distance: NaN })).rejects.toThrow();
  });
});

describe('the range', () => {
  const archer = (count = 3) =>
    fighter('mira', { wielded: ['bow'], ammunition: { bow: count } });

  it.each([
    ['longsword', 5, null],
    ['longsword', 10, 5],
    ['glaive', 10, null],
    ['glaive', 15, 10],
    ['handaxe', 60, null],
    ['handaxe', 65, 60],
    ['bow', 320, null],
    ['bow', 325, 320],
  ])('%s at %d feet', async (weapon, distance, max) => {
    const mira = fighter('mira', {
      wielded: [weapon],
      ammunition: { bow: 1 },
    });
    const { refused } = await attack([2, 2], { weapon, distance }, { mira });
    expect(refused).toEqual(
      max && { code: 'combat.out-of-range', detail: { distance, max } },
    );
  });

  it.each([
    [80, undefined, []],
    [85, undefined, ['long range']],
    [5, undefined, ['enemy too close']],
    [5, 'blinded', []],
    [5, 'incapacitated', []],
  ] as const)(
    'a bow at %d feet, target %s',
    async (distance, condition, expected) => {
      const orc = condition
        ? addCondition(fighter('orc'), { condition })
        : fighter('orc');
      const { attack: made } = await attack(
        [2, 2],
        { weapon: 'bow', distance },
        { mira: archer(), orc },
      );
      expect(made?.test?.disadvantage).toEqual(expected);
    },
  );

  it('spends the ammunition, even on a miss', async () => {
    const shot = { weapon: 'bow', distance: 50 };
    const { mira } = await attack([2], shot, { mira: archer(1) });
    expect(mira.ammunition).toEqual({ bow: 0 });
    for (const empty of [archer(0), fighter('mira', { wielded: ['bow'] })]) {
      const { refused, mira: kept } = await attack([], shot, { mira: empty });
      expect(refused?.code).toBe('combat.no-ammunition');
      expect(kept.budget.action).toBe(true);
    }
  });

  it('lets go of a thrown weapon, of one only', async () => {
    const mira = fighter('mira', { wielded: ['handaxe', 'handaxe'] });
    const weapon = 'handaxe';
    const thrown = await attack([2], { weapon, distance: 20 }, { mira });
    expect(thrown.mira.wielded).toEqual(['handaxe']);
    expect(thrown.attack?.test?.disadvantage).toEqual([]);
    const held = await attack([2], { weapon }, { mira });
    expect(held.mira.wielded).toHaveLength(2);
  });

  it('needs one for a ranged weapon', async () => {
    const mira = fighter('mira', { wielded: ['broken-bow'] });
    await expect(
      attack([], { weapon: 'broken-bow' }, { mira }),
    ).rejects.toThrow();
  });
});

describe('the hands', () => {
  it('must hold the weapon, unless it is natural', async () => {
    const mira = fighter('mira', { wielded: [] });
    expect((await attack([], {}, { mira })).refused).toEqual({
      code: 'combat.not-wielded',
      detail: { weapon: 'longsword' },
    });
    const { refused } = await attack([2], { weapon: 'bite' }, { mira });
    expect(refused).toBeNull();
  });

  it('must be both free for two hands', async () => {
    const hands = (weapon: string) =>
      fighter('mira', { gear: shielded, wielded: [weapon] });
    const refused = async (weapon: string, twoHands = false) =>
      (await attack([2], { weapon, twoHands }, { mira: hands(weapon) })).refused
        ?.code;
    expect(await refused('longsword')).toBeUndefined();
    expect(await refused('longsword', true)).toBe('combat.no-free-hand');
    expect(await refused('greatsword')).toBe('combat.no-free-hand');
  });

  it('give the bigger die of a versatile weapon', async () => {
    const { attack: made } = await attack([15, 10], { twoHands: true });
    expect(made?.damage?.parts[0].dice.faces).toBe(10);
  });
});

describe('who may attack', () => {
  it('not the incapacitated, the dead, nor against the dead', async () => {
    const stunned = addCondition(fighter('mira'), { condition: 'stunned' });
    expect((await attack([], {}, { mira: stunned })).refused?.code).toBe(
      'combat.incapacitated',
    );
    const mira = takeDamage(fighter('mira'), 20);
    expect((await attack([], { weapon: 'bite' }, { mira })).refused).toEqual({
      code: 'combat.dead',
      detail: { id: 'mira' },
    });
    const orc = takeDamage(fighter('orc'), 20);
    expect((await attack([], {}, { orc })).refused).toEqual({
      code: 'combat.dead',
      detail: { id: 'orc' },
    });
  });

  it('not the charmed against who charmed them', async () => {
    const charmed = (source: string) =>
      addCondition(fighter('mira'), { condition: 'charmed', source });
    const by = await attack([], {}, { mira: charmed('orc') });
    expect(by.refused).toEqual({
      code: 'combat.charmed',
      detail: { by: 'orc' },
    });
    const other = await attack([2], {}, { mira: charmed('elf') });
    expect(other.refused).toBeNull();
  });

  it('only in its turn, except as a reaction or for free', async () => {
    const back = { attacker: 'orc', target: 'mira' };
    expect((await attack([], back)).refused?.code).toBe('combat.not-its-turn');
    const reaction = await attack([2], { ...back, cost: 'reaction' });
    expect(reaction.orc.budget).toMatchObject({
      action: true,
      reaction: false,
    });
    const free = await attack([2], { ...back, cost: null });
    expect(free.orc.budget).toEqual(free.initial.combatants['orc'].budget);
  });

  it('as many times as the action gives', async () => {
    const combat = new Combat(loadedRoller([2, 2, 2]));
    const mira = fighter('mira', { attacksPerAction: 2 });
    await play(fight(mira, fighter('orc')), async (ctx) => {
      const status = async (request: Partial<AttackRequest> = {}) => {
        const result = await combat.attack(ctx, { ...swing, ...request });
        return result.status === 'failure' ? result.reason : result.status;
      };
      expect(await status()).toBe('success');
      expect(await status()).toBe('success');
      expect(await status()).toEqual({
        code: 'combat.spent',
        detail: { cost: 'action' },
      });
      expect(await status({ cost: 'bonusAction' })).toBe('success');
    });
  });
});

describe('the conditions in a test', () => {
  const mira = fighter('mira');
  const orc = fighter('orc');
  const [longsword] = weapons;

  /** What the effect makes of a test, from the d20 that it is given. */
  async function run(test: CombatTest) {
    const pipeline = d20Pipeline<CombatTest, CombatRefusal>(
      loadedRoller([15, 15]),
    );
    pipeline.use(conditionsEffect());
    const result = await pipeline.run(test);
    if (result.status === 'failure') throw new Error(result.reason.code);
    return result.value;
  }
  const having = (combatant: Combatant, condition: Condition, source = 'elf') =>
    addCondition(combatant, { condition, source });

  it.each<[Condition, string[], string[]]>([
    ['blinded', [], ['blinded']],
    ['frightened', [], ['frightened']],
    ['poisoned', [], ['poisoned']],
    ['prone', [], ['prone']],
    ['restrained', [], ['restrained']],
    ['grappled', [], ['grappled']],
    ['invisible', ['invisible'], []],
    ['deafened', [], []],
  ])('attacks when %s', async (condition, advantage, disadvantage) => {
    const attacker = having(mira, condition);
    const test = attackTest(attacker, orc, longsword, { distance: 5 });
    expect(await run(test)).toMatchObject({ advantage, disadvantage });
  });

  it('attacks its grappler without a penalty', async () => {
    const attacker = having(mira, 'grappled', 'orc');
    const test = attackTest(attacker, orc, longsword, { distance: 5 });
    expect((await run(test)).disadvantage).toEqual([]);
  });

  it.each<[Condition, number, string[], string[], boolean]>([
    ['blinded', 5, ['target blinded'], [], false],
    ['restrained', 5, ['target restrained'], [], false],
    ['stunned', 5, ['target stunned'], [], false],
    ['petrified', 5, ['target petrified'], [], false],
    ['paralyzed', 5, ['target paralyzed'], [], true],
    ['paralyzed', 10, ['target paralyzed'], [], false],
    ['prone', 5, ['target prone'], [], false],
    ['prone', 10, [], ['target prone'], false],
    ['invisible', 5, [], ['target invisible'], false],
    ['unconscious', 5, ['target unconscious', 'target prone'], [], true],
    ['unconscious', 10, ['target unconscious'], ['target prone'], false],
  ])(
    'is attacked when %s, at %d feet',
    async (condition, distance, advantage, disadvantage, critical) => {
      const target = having(orc, condition);
      const test = attackTest(mira, target, weapons[2], { distance });
      const done = await run(test);
      expect(done).toMatchObject({ advantage, disadvantage });
      expect(done.result?.critical).toBe(critical);
    },
  );

  it('is attacked when dodging', async () => {
    const test = attackTest(mira, { ...orc, dodging: true }, longsword, {
      distance: 5,
    });
    expect((await run(test)).disadvantage).toEqual(['target dodging']);
  });

  it.each(['paralyzed', 'petrified', 'stunned', 'unconscious'] as const)(
    'fails strength and dexterity saves when %s',
    async (condition) => {
      const roller = having(mira, condition);
      const save = async (ability: 'strength' | 'dexterity' | 'wisdom') =>
        (await run(combatTest(roller, savingThrow(roller.creature, ability))))
          .automatic;
      expect(await save('strength')).toBe('failure');
      expect(await save('dexterity')).toBe('failure');
      expect(await save('wisdom')).toBeNull();
    },
  );

  it('keeps an automatic success', async () => {
    const roller = having(mira, 'stunned');
    const situation: Situation = { automatic: 'success' };
    const save = savingThrow(roller.creature, 'dexterity', situation);
    expect((await run(combatTest(roller, save))).automatic).toBe('success');
  });

  it('changes dexterity saves when restrained or dodging', async () => {
    const save = savingThrow(mira.creature, 'dexterity');
    const restrained = combatTest(having(mira, 'restrained'), save);
    expect((await run(restrained)).disadvantage).toEqual(['restrained']);
    const dodging = combatTest({ ...mira, dodging: true }, save);
    expect((await run(dodging)).advantage).toEqual(['dodging']);
  });

  it('hinders checks when poisoned, initiative when incapacitated', async () => {
    const check = abilityCheck(mira.creature, 'wisdom');
    const poisoned = having(mira, 'poisoned');
    expect((await run(combatTest(poisoned, check))).disadvantage).toEqual([
      'poisoned',
    ]);
    const stunned = having(mira, 'stunned');
    expect((await run(combatTest(stunned, check))).disadvantage).toEqual([]);
    expect((await run(initiativeTest(stunned))).disadvantage).toEqual([
      'incapacitated',
    ]);
    const invisible = initiativeTest(having(mira, 'invisible'));
    expect((await run(invisible)).advantage).toEqual(['invisible']);
  });

  it('takes 2 for each level of exhaustion', async () => {
    const check = abilityCheck(mira.creature, 'wisdom');
    const tired = combatTest(exhaust(mira, 2), check);
    expect((await run(tired)).result?.total).toBe(11);
  });

  it('leaves an attack without a target alone', async () => {
    const test = attackTest(mira, orc, longsword, { distance: 5 });
    expect((await run({ ...test, target: null })).advantage).toEqual([]);
  });
});

describe('damage', () => {
  const request = (
    more: Partial<DamageRequest> = {},
  ): Omit<DamageRequest, 'target'> => ({
    parts: [
      { dice: '1d8', type: 'slashing', rolls: [7] },
      { dice: '1d6+1', type: 'fire', rolls: [4] },
      { dice: '1d6', type: 'fire', rolls: [6] },
    ],
    ...more,
  });
  const taken = (combatant: Combatant, more?: Partial<DamageRequest>) =>
    resolveDamage(createDamage(combatant, request(more))).types.map(
      (type) => type.taken,
    );
  const defended = (defenses: CombatantInput['defenses']) =>
    fighter('orc', { defenses });

  it('applies the defenses to the whole of a type', () => {
    expect(taken(fighter('orc'))).toEqual([7, 11]);
    expect(taken(defended({ resistances: ['fire'] }))).toEqual([7, 5]);
    expect(taken(defended({ vulnerabilities: ['slashing'] }))).toEqual([
      14, 11,
    ]);
    expect(taken(defended({ immunities: ['fire'] }))).toEqual([7, 0]);
  });

  it('halves, resists, then doubles, rounding down each time', () => {
    const both = defended({
      resistances: ['fire'],
      vulnerabilities: ['fire'],
    });
    expect(taken(both, { halved: ['save'] })).toEqual([3, 4]);
  });

  it('resists everything when petrified', () => {
    const stone = addCondition(fighter('orc'), { condition: 'petrified' });
    expect(taken(stone)).toEqual([3, 5]);
  });

  it('is never negative', () => {
    const parts: DamageRequest['parts'] = [
      {
        dice: '1d4',
        type: 'cold',
        rolls: [1],
        bonuses: [{ label: 'strength', value: -3 }],
      },
    ];
    expect(taken(fighter('orc'), { parts })).toEqual([0]);
    parts[0].bonuses = [{ label: 'strength', value: NaN }];
    expect(() => taken(fighter('orc'), { parts })).toThrow('Invalid bonus');
    expect(() =>
      taken(fighter('orc'), { parts: [{ ...parts[0], rolls: [] }] }),
    ).toThrow('not been rolled');
  });

  it('is rolled once for several targets, or for each one', async () => {
    const combat = new Combat(loadedRoller([3, 4]));
    const parts: DamageRequest['parts'] = [
      { dice: '2d6', type: 'fire', rolls: [6, 5] },
    ];
    const { combatants } = await play(
      fight(fighter('mira'), fighter('orc')),
      async (ctx) => {
        await combat.damage(ctx, { target: 'mira', parts });
        await combat.damage(ctx, { target: 'orc', parts, halved: ['save'] });
        await combat.damage(ctx, {
          target: 'orc',
          parts: [{ dice: { count: 2, faces: 6, modifier: 0 }, type: 'cold' }],
        });
      },
    );
    expect(combatants['mira'].hitPoints.current).toBe(9);
    expect(combatants['orc'].hitPoints.current).toBe(8);
  });

  it('says nothing of the dead, nor of the immune', async () => {
    const combat = new Combat(loadedRoller([]));
    const immune = defended({ immunities: ['slashing', 'fire'] });
    const dead = takeDamage(fighter('mira'), 20);
    const { events } = await play(fight(dead, immune), async (ctx) => {
      await combat.damage(ctx, { target: 'mira', ...request() });
      await combat.damage(ctx, { target: 'orc', ...request() });
    });
    expect(events).toEqual([]);
  });
});

describe('healing', () => {
  it('rolls, and says what was really gained', async () => {
    const combat = new Combat(loadedRoller([5, 6]));
    const hurt = takeDamage(fighter('mira', { deathSaves: true }), 20);
    const dead = takeDamage(fighter('orc'), 20);
    const bonuses = [{ label: 'wisdom', value: 3 }];
    const { combatants, events } = await play(
      fight(hurt, dead),
      async (ctx) => {
        await combat.heal(ctx, { target: 'mira', dice: '1d8+1', bonuses });
        await combat.heal(ctx, { target: 'orc', dice: '1d8' });
        await combat.heal(ctx, {
          target: 'mira',
          bonuses: [{ label: 'lay on hands', value: 50 }],
        });
      },
    );
    expect(combatants['mira'].hitPoints.current).toBe(20);
    expect(combatants['orc'].dead).toBe(true);
    expect(events).toEqual([
      { name: 'combat.healed', data: { id: 'mira', amount: 9 } },
      { name: 'combat.healed', data: { id: 'mira', amount: 11 } },
    ]);
  });
});

describe('the effects of the game', () => {
  const source = 'game';

  it('see the attack and act on each pipeline', async () => {
    const combat = new Combat(loadedRoller([15, 8]));
    // Uncanny Dodge, on the damage only.
    combat.pipelines.damage.use({
      source,
      order: before(damageOrder.resolve),
      middleware: async (ctx) => {
        ctx.update((draft) => {
          draft.halved.push('uncanny dodge');
        });
        await ctx.next();
      },
    });
    const seen: unknown[] = [];
    combat.pipelines.attack.use({
      source,
      order: before(attackOrder.damage),
      middleware: async (ctx) => {
        seen.push(ctx.value.pending.attack?.test?.result?.success);
        await ctx.next();
      },
    });
    const { orc } = await attack([], {}, { combat });
    expect(orc.hitPoints.current).toBe(15);
    expect(seen).toEqual([true]);
    expect(combat.removeBySource(source)).toBe(2);
  });

  it.each(['test', 'damage'] as const)(
    'may prevent an attack in its %s, which then costs nothing',
    async (name) => {
      const combat = new Combat(loadedRoller([15, 8]));
      const reason: CombatRefusal = {
        code: 'combat.prevented',
        detail: { by: 'sanctuary' },
      };
      const config = {
        source,
        order: before(d20Order.roll),
        middleware: async (ctx: { refuse(reason: CombatRefusal): never }) =>
          ctx.refuse(reason),
      };
      if (name === 'test') combat.pipelines.test.use(config);
      else combat.pipelines.damage.use(config);
      const { refused, state, initial } = await attack([], {}, { combat });
      expect(refused).toEqual(reason);
      expect(state).toEqual(initial);
    },
  );

  it('may attack in the middle of an attack', async () => {
    const combat = new Combat(loadedRoller([2, 15, 8]));
    combat.pipelines.attack.use({
      source,
      order: before(attackOrder.damage),
      middleware: async (ctx) => {
        const { request, test } = ctx.value.pending.attack ?? {};
        if (request?.attacker === 'mira' && !test?.result?.success) {
          await combat.attack(ctx, {
            ...swing,
            attacker: 'orc',
            target: 'mira',
            cost: 'reaction',
          });
        }
        await ctx.next();
      },
    });
    const { mira, attack: made } = await attack([], {}, { combat });
    expect(made?.request.attacker).toBe('mira');
    expect(mira.hitPoints.current).toBe(9);
  });

  it('must let the rules resolve', async () => {
    const parts: DamageRequest['parts'] = [{ dice: '1d6', type: 'fire' }];
    const stop = async () => undefined;
    const state = fight(fighter('mira'), fighter('orc'));

    const combat = new Combat(loadedRoller([15, 5, 5]));
    combat.pipelines.test.use({
      source,
      order: before(d20Order.resolve),
      middleware: stop,
    });
    combat.pipelines.damage.use({
      source,
      order: before(damageOrder.resolve),
      middleware: stop,
    });
    combat.pipelines.healing.use({
      source,
      order: before(healingOrder.resolve),
      middleware: stop,
    });
    await expect(attack([], {}, { combat })).rejects.toThrow();
    await expect(
      play(state, async (ctx) => {
        await combat.damage(ctx, { target: 'orc', parts });
      }),
    ).rejects.toThrow();
    await expect(
      play(state, async (ctx) => {
        await combat.heal(ctx, { target: 'orc', dice: '1d6' });
      }),
    ).rejects.toThrow();
    await expect(
      new Combat(loadedRoller([])).begin([fighter('mira')], {
        mira: { automatic: 'success' },
      }),
    ).rejects.toThrow('"mira" has no initiative');
  });

  it('may refuse a heal, which refuses nothing else', async () => {
    const combat = new Combat(loadedRoller([]));
    combat.pipelines.healing.use({
      source,
      order: before(healingOrder.roll),
      middleware: async (ctx) =>
        ctx.refuse({ code: 'combat.prevented', detail: { by: 'chill touch' } }),
    });
    const initial = fight(takeDamage(fighter('mira'), 5));
    const state = await play(initial, async (ctx) => {
      const { status } = await combat.heal(ctx, {
        target: 'mira',
        dice: '1d8',
      });
      expect(status).toBe('failure');
    });
    expect(state).toEqual(initial);
  });
});

describe('the initiative', () => {
  it('sorts by total, then dexterity, then the order given', async () => {
    const quick = (id: string, dexterity: number) =>
      fighter(id, { creature: creature(id, dexterity) });
    const combat = new Combat(loadedRoller([10, 8, 10, 18, 3]));
    const { state, initiative } = await combat.begin(
      [quick('a', 10), quick('b', 14), quick('c', 10), quick('d', 10)],
      { d: { disadvantage: ['surprised'] } },
    );
    expect(state.turn.order.map(({ id }) => id)).toEqual(['b', 'a', 'c', 'd']);
    expect(initiative[3].result?.total).toBe(3);
    expect(state.turn).toMatchObject({ current: 'b', round: 1 });
  });

  it('refuses the same id twice', async () => {
    const combat = new Combat(loadedRoller([10, 10]));
    await expect(
      combat.begin([fighter('mira'), fighter('mira')]),
    ).rejects.toThrow('already takes part');
  });
});

describe('the actions', () => {
  const combat = new Combat(loadedRoller([]));
  const start = (mira = fighter('mira')) => fight(mira, fighter('orc'));

  it('moves, with Dash for more', async () => {
    const { combatants } = await play(start(), async (ctx) => {
      await combat.move(ctx, 'mira', 20);
      expect(await combat.move(ctx, 'mira', 15)).toMatchObject({
        reason: {
          code: 'combat.no-movement',
          detail: { needed: 15, left: 10 },
        },
      });
      await combat.dash(ctx, 'mira');
      await combat.move(ctx, 'mira', 20, { difficult: true });
    });
    expect(combatants['mira'].budget).toMatchObject({
      action: false,
      moved: 60,
      dashes: 1,
    });
  });

  it('crawls, or stands up for half of the speed', async () => {
    const prone = addCondition(fighter('mira', { speed: 25 }), {
      condition: 'prone',
    });
    const { combatants } = await play(start(prone), async (ctx) => {
      await combat.move(ctx, 'mira', 5);
      await combat.standUp(ctx, 'mira');
      expect((await combat.standUp(ctx, 'mira')).status).toBe('success');
    });
    expect(combatants['mira'].effects).toEqual([]);
    expect(combatants['mira'].budget.moved).toBe(22);
  });

  it('does not stand up when held', async () => {
    const held = addCondition(
      addCondition(fighter('mira'), { condition: 'prone' }),
      { condition: 'grappled' },
    );
    await play(start(held), async (ctx) => {
      expect((await combat.standUp(ctx, 'mira')).status).toBe('failure');
    });
  });

  it('spends each resource once, in its turn', async () => {
    const { combatants } = await play(start(), async (ctx) => {
      const code = async (id: string, cost: 'action' | 'reaction') => {
        const result = await combat.spend(ctx, id, cost);
        return result.status === 'failure' ? result.reason.code : null;
      };
      expect((await combat.dodge(ctx, 'mira')).status).toBe('success');
      expect(await code('mira', 'action')).toBe('combat.spent');
      expect(await code('orc', 'action')).toBe('combat.not-its-turn');
      expect(await code('orc', 'reaction')).toBeNull();
      expect(await code('orc', 'reaction')).toBe('combat.spent');
      expect((await combat.move(ctx, 'orc', 5)).status).toBe('failure');
    });
    expect(combatants['mira'].dodging).toBe(true);
  });

  it('does not move the dead', async () => {
    const dead = takeDamage(fighter('mira'), 20);
    await play(start(dead), async (ctx) => {
      expect((await combat.move(ctx, 'mira', 5)).status).toBe('failure');
    });
  });

  it('changes a combatant, and records its death', async () => {
    const { events, turn } = await play(start(), async (ctx) => {
      combat.change(ctx, 'mira', (mira) => mira);
      combat.change(ctx, 'mira', (mira) => grantTemporary(mira, 5));
      combat.change(ctx, 'orc', (orc) => exhaust(orc, 6));
    });
    expect(events).toEqual([{ name: 'combat.died', data: { id: 'orc' } }]);
    expect(turn.order[1].left).toBe(true);
  });
});

describe('a turn', () => {
  async function turn(
    state: CombatState,
    rolls: number[] = [],
    combat?: Combat,
  ) {
    const result = await (combat ?? new Combat(loadedRoller(rolls))).turn.run(
      state,
    );
    if (result.status === 'failure') throw new Error(result.reason.code);
    return result.value;
  }

  it('gives back the budget and ends the dodge', async () => {
    const spent: Combatant = {
      ...fighter('mira'),
      dodging: true,
      budget: {
        action: false,
        bonusAction: false,
        reaction: false,
        attacks: 1,
        moved: 30,
        dashes: 1,
        interaction: false,
        fired: ['crossbow'],
        light: [{ weapon: 'dagger', thrown: true }],
        lightUsed: true,
        cleave: { weapon: 'greataxe', target: 'orc', used: true },
        followUp: 'attack',
        leapt: true,
      },
    };
    const { combatants } = await turn(fight(spent));
    expect(combatants['mira']).toEqual(fighter('mira'));
  });

  it('plays the actions of the game', async () => {
    const combat = new Combat(loadedRoller([15, 8]));
    combat.turn.actions.use({
      source: 'game',
      order: step,
      middleware: async (ctx) => {
        await combat.attack(ctx, swing);
        await ctx.next();
      },
    });
    const next = await turn(fight(fighter('mira'), fighter('orc')), [], combat);
    expect(next.turn.current).toBe('orc');
    expect(next.events.map(({ name }) => name)).toEqual([
      'combat.damaged',
      'turn.ended',
    ]);
    expect(combat.removeBySource('game')).toBe(1);
  });

  it('ends the conditions, at its start or at its end', async () => {
    const until = (phase: 'start' | 'end', round: number) => ({
      id: 'mira',
      round,
      phase,
    });
    const orc = [
      { condition: 'blinded', until: until('start', 1) } as const,
      { condition: 'poisoned', until: until('end', 1) } as const,
      { condition: 'stunned', until: until('end', 2) } as const,
    ].reduce(addCondition, fighter('orc'));
    const combat = new Combat(loadedRoller([]));
    let during: string[] = [];
    const list = (state: CombatState) =>
      conditionsOf(state.combatants['orc']).map(({ condition }) => condition);
    combat.turn.actions.use({
      source: 'game',
      order: step,
      middleware: async (ctx) => {
        during = list(ctx.value);
      },
    });
    const after = await turn(fight(fighter('mira'), orc), [], combat);
    expect(during).toEqual(['poisoned', 'stunned']);
    expect(list(after)).toEqual(['stunned']);
  });

  it.each([
    ['a success', 10, { successes: 1, failures: 0 }],
    ['a failure', 9, { successes: 0, failures: 1 }],
    ['a natural 1', 1, { successes: 0, failures: 2 }],
  ])('makes a death save: %s', async (_, roll, saves) => {
    const down = takeDamage(fighter('mira', { deathSaves: true }), 20);
    const { combatants } = await turn(fight(down), [roll]);
    expect(combatants['mira'].deathSaves).toMatchObject(saves);
  });

  it('wakes up on a natural 20', async () => {
    const down = takeDamage(fighter('mira', { deathSaves: true }), 20);
    const { combatants, events } = await turn(fight(down), [20]);
    expect(combatants['mira'].hitPoints.current).toBe(1);
    expect(events[0].name).toBe('combat.healed');
  });

  it('dies of its last failure, and plays no more', async () => {
    const down = takeDamage(fighter('mira', { deathSaves: true }), 20);
    const last = takeDamage(down, 1);
    const next = await turn(fight(last, fighter('orc')), [1]);
    expect(next.combatants['mira'].dead).toBe(true);
    expect(next.events).toMatchObject([
      { name: 'combat.died' },
      { name: 'turn.ended', data: { next: { id: 'orc', round: 1 } } },
    ]);
  });

  it('is refused with its death save, and fails if it is not resolved', async () => {
    const state = fight(takeDamage(fighter('mira', { deathSaves: true }), 20));
    const combat = new Combat(loadedRoller([10]));
    const remove = combat.pipelines.test.use({
      source: 'game',
      order: before(d20Order.roll),
      middleware: async (ctx) =>
        ctx.refuse({ code: 'combat.prevented', detail: { by: 'game' } }),
    });
    await expect(turn(state, [], combat)).rejects.toThrow('combat.prevented');
    remove();
    combat.pipelines.test.use({
      source: 'game',
      order: before(d20Order.resolve),
      middleware: async () => undefined,
    });
    await expect(turn(state, [], combat)).rejects.toThrow();
  });
});
